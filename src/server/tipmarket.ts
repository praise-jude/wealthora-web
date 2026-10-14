import "server-only";
import { get, getMany, listAll, newId, nowIso, op, Q, tableName, transact, update, withLock } from "./appwrite";
import { realBalance, type FixtureRow, type SelectionRow } from "./betting";
import { sql } from "./sql";
import { pickLabel } from "@/lib/betting";

/**
 * Tipster marketplace: tipsters (members who made their profile public) sell a slip of picks for a price they set. Buyers pay
 * from their Funding wallet before the first match kicks off and see the picks at once (and can load them into their slip).
 * The site keeps its share (Admin → Settings → Business, "Tip marketplace: our share"); the rest goes straight to the tipster's
 * wallet. Every slip is graded on the results (won when every pick wins; void picks drop out), so each tipster's record of paid
 * tips is public and honest. After kick-off anyone can see the picks, so a record can't be hidden.
 */
export const TIP_PRICE_MIN = 100, TIP_PRICE_MAX = 10_000; // naira
export const TIP_MAX_LEGS = 10;

type PaidTipRow = { tipster_id: string; title: string; note: string | null; price: number; legs: string; odds: number; starts_at: string; status: string; sales: number; created_at: string; settled_at: string | null };
export type Leg = { selectionId: string; match: string; league: string; label: string; odds: number; startsAt: string; status: string };
export type MarketTip = { id: string; tipsterId: string; tipster: string; title: string; note: string | null; price: number; odds: number; legs: number; startsAt: string; status: string; sales: number; record: { won: number; lost: number } };

const shortName = (name: string) => {
  const p = name.trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1]![0]}.` : p[0]!;
};
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

async function legsOf(ids: string[]): Promise<Leg[]> {
  const sels = await getMany<SelectionRow>("selections", ids);
  const fx = await getMany<FixtureRow>("fixtures", [...new Set([...sels.values()].map((s) => s.fixture_id))]);
  return ids.flatMap((id) => {
    const s = sels.get(id);
    const f = s ? fx.get(s.fixture_id) : null;
    return s && f ? [{ selectionId: id, match: `${f.home} v ${f.away}`, league: f.league, label: pickLabel(s.market, s.outcome, f.home, f.away, f.sport), odds: s.odds, startsAt: f.starts_at, status: s.status }] : [];
  });
}

/** A tipster puts a slip on sale. selectionIds come from open matches that haven't started. */
export async function createPaidTip(userId: string, input: { selectionIds: string[]; title: string; note: string; priceNaira: number }): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const u = await get<{ tipster: boolean | null; disabled: boolean | null }>("users", userId);
  if (!u?.tipster || u.disabled) return { ok: false, error: "Make your profile public as a tipster first (Dashboard → Tipsters)." };
  const ids = [...new Set(input.selectionIds.map(String))].slice(0, TIP_MAX_LEGS + 1);
  if (!ids.length || ids.length > TIP_MAX_LEGS) return { ok: false, error: `Add 1 to ${TIP_MAX_LEGS} picks.` };
  const title = input.title.trim().replace(/\s+/g, " ").slice(0, 80);
  if (title.length < 3) return { ok: false, error: "Give the slip a title, e.g. \"Saturday 3-fold\"." };
  const price = Math.round(Number(input.priceNaira));
  if (!(price >= TIP_PRICE_MIN && price <= TIP_PRICE_MAX)) return { ok: false, error: `Set a price from ₦${TIP_PRICE_MIN} to ₦${TIP_PRICE_MAX.toLocaleString("en-US")}.` };
  const legs = await legsOf(ids);
  if (legs.length !== ids.length) return { ok: false, error: "One of the picks wasn't found. Pick again." };
  const now = Date.now();
  if (legs.some((l) => l.status !== "open" || Date.parse(l.startsAt) <= now + 5 * 60_000)) return { ok: false, error: "Every pick must be on a match that starts in more than 5 minutes." };
  if (new Set(legs.map((l) => l.match)).size !== legs.length) return { ok: false, error: "Only one pick per match." };
  const odds = Math.round(legs.reduce((t, l) => t * (l.odds / 100), 1) * 100);
  const startsAt = legs.map((l) => l.startsAt).sort()[0]!;
  const id = newId();
  await transact([op.create("paid_tips", id, { tipster_id: userId, title, note: input.note.trim().slice(0, 300) || null, price: price * 100, legs: JSON.stringify(ids), odds, starts_at: startsAt, status: "open", sales: 0, created_at: nowIso(), settled_at: null })]);
  return { ok: true, id };
}

/** Each tipster's graded paid-tip record. */
async function records(tipsterIds: string[]): Promise<Map<string, { won: number; lost: number }>> {
  if (!tipsterIds.length) return new Map();
  const r = await sql<{ tipster_id: string; won: number; lost: number }>(
    `SELECT tipster_id, COUNT(*) FILTER (WHERE status = 'won')::int AS won, COUNT(*) FILTER (WHERE status = 'lost')::int AS lost FROM ${tableName("paid_tips")} WHERE tipster_id = ANY($1) GROUP BY tipster_id`,
    [tipsterIds],
  );
  return new Map(r.rows.map((x) => [x.tipster_id, { won: Number(x.won), lost: Number(x.lost) }]));
}

async function toMarket(rows: (PaidTipRow & { $id: string })[]): Promise<MarketTip[]> {
  const users = await getMany<{ name: string }>("users", [...new Set(rows.map((r) => r.tipster_id))]);
  const rec = await records([...new Set(rows.map((r) => r.tipster_id))]);
  return rows.map((r) => ({
    id: r.$id, tipsterId: r.tipster_id, tipster: shortName(users.get(r.tipster_id)?.name ?? "Tipster"), title: r.title, note: r.note, price: r.price, odds: r.odds,
    legs: (JSON.parse(r.legs) as string[]).length, startsAt: r.starts_at, status: r.status, sales: r.sales, record: rec.get(r.tipster_id) ?? { won: 0, lost: 0 },
  }));
}

/** Slips still on sale (first match not started), soonest first. */
export async function openTips(now = Date.now()): Promise<MarketTip[]> {
  const rows = await listAll<PaidTipRow>("paid_tips", [Q.equal("status", "open"), Q.gt("starts_at", new Date(now).toISOString()), Q.asc("starts_at"), Q.limit(100)]);
  return toMarket(rows);
}
/** Recently graded slips (public, with picks). */
export async function recentResults(limit = 20): Promise<(MarketTip & { picks: Leg[] })[]> {
  const rows = await listAll<PaidTipRow>("paid_tips", [Q.notEqual("status", "open"), Q.desc("settled_at"), Q.limit(limit)]);
  const m = await toMarket(rows);
  return Promise.all(m.map(async (t, i) => ({ ...t, picks: await legsOf(JSON.parse(rows[i]!.legs) as string[]) })));
}

/** The picks, for the tipster, a buyer, or anyone once the first match has kicked off. */
export async function tipPicks(tipId: string, viewerId: string | null): Promise<Leg[] | null> {
  const t = await get<PaidTipRow>("paid_tips", tipId);
  if (!t) return null;
  const open = Date.parse(t.starts_at) > Date.now();
  if (open && viewerId !== t.tipster_id && !(viewerId && (await get("tip_sales", `${tipId}:${viewerId}`)))) return null;
  return legsOf(JSON.parse(t.legs) as string[]);
}

export async function myPurchases(userId: string): Promise<string[]> {
  return (await listAll<{ tip_id: string }>("tip_sales", [Q.equal("buyer_id", userId), Q.desc("created_at"), Q.limit(100)])).map((r) => r.tip_id);
}

/** Buy a slip: price from the buyer's wallet; the tipster gets it less our share, at once. Once per buyer, before kick-off. */
export async function buyTip(buyerId: string, tipId: string, cutPct: number): Promise<{ ok: true; legs: Leg[] } | { ok: false; error: string }> {
  const t = await get<PaidTipRow>("paid_tips", tipId);
  if (!t || t.status !== "open") return { ok: false, error: "This slip isn't on sale." };
  if (Date.parse(t.starts_at) <= Date.now()) return { ok: false, error: "Its first match has started: it can't be bought any more." };
  if (t.tipster_id === buyerId) return { ok: false, error: "That's your own slip." };
  const saleId = `${tipId}:${buyerId}`;
  const cut = Math.round((t.price * Math.min(90, Math.max(0, cutPct))) / 100);
  const res = await withLock(`funding:${buyerId}`, async (): Promise<string | null> => {
    if (await get("tip_sales", saleId)) return "You already bought this slip.";
    const balance = await realBalance(buyerId);
    if (balance < t.price) return `This slip costs ${naira(t.price)}; your wallet has ${naira(balance)}.`;
    const at = nowIso();
    const ref = `TIP-${newId().slice(0, 10).toUpperCase()}`;
    await transact([
      op.create("tip_sales", saleId, { tip_id: tipId, buyer_id: buyerId, tipster_id: t.tipster_id, price: t.price, cut, created_at: at }),
      op.create("ledger_entries", `tb${newId()}`, { user_id: buyerId, wallet: "funding", amount: -t.price, kind: "tip_purchase", status: "completed", ref: `${ref}-B`, description: `Tipster slip: ${t.title}`.slice(0, 290), provider: "tipmarket", created_at: at }),
      op.create("ledger_entries", `ts${newId()}`, { user_id: t.tipster_id, wallet: "funding", amount: t.price - cut, kind: "tip_sale", status: "completed", ref: `${ref}-S`, description: `Sold your slip: ${t.title}`.slice(0, 290), provider: "tipmarket", created_at: at }),
      op.create("notifications", newId(), { user_id: t.tipster_id, title: "You sold a slip", body: `Someone bought "${t.title}". ${naira(t.price - cut)} is in your wallet.`, read_at: null, created_at: at }),
    ]);
    await update("paid_tips", tipId, { sales: (t.sales ?? 0) + 1 }).catch(() => {});
    return null;
  });
  if (res) return { ok: false, error: res };
  return { ok: true, legs: await legsOf(JSON.parse(t.legs) as string[]) };
}

/** A tipster's own slips and what they earned. */
export async function mySlips(userId: string): Promise<{ tips: MarketTip[]; earned: number }> {
  const rows = await listAll<PaidTipRow>("paid_tips", [Q.equal("tipster_id", userId), Q.desc("created_at"), Q.limit(50)]);
  const e = await sql<{ n: number }>(`SELECT COALESCE(SUM(price - cut), 0)::bigint AS n FROM ${tableName("tip_sales")} WHERE tipster_id = $1`, [userId]);
  return { tips: await toMarket(rows), earned: Number(e.rows[0]?.n ?? 0) };
}

/** Grade slips whose matches are all settled: won when every non-void pick won; void when every pick was void. */
export async function gradePaidTips(now = Date.now()): Promise<number> {
  const rows = await listAll<PaidTipRow>("paid_tips", [Q.equal("status", "open"), Q.lt("starts_at", new Date(now).toISOString()), Q.limit(300)]);
  let n = 0;
  for (const t of rows) {
    const sels = [...(await getMany<SelectionRow>("selections", JSON.parse(t.legs) as string[])).values()];
    const live = sels.filter((s) => s.status !== "void");
    const status = live.some((s) => s.status === "lost") ? "lost" : sels.some((s) => s.status === "open") ? null : live.length ? "won" : "void";
    if (!status) continue;
    await update("paid_tips", t.$id, { status, settled_at: nowIso() }).then(() => n++, () => {});
  }
  return n;
}
