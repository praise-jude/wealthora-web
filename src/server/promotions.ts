/**
 * Promotions run from Admin → Promotions, each between a start and an end time:
 *  - acca_x:   "Acca Boost Bonanza": the accumulator boost table is multiplied (e.g. ×2) while it runs.
 *  - cashback: a share of each member's net loss on real-money sports bets placed while it ran (optionally in one league) comes
 *              back as a free bet, up to a cap, paid automatically a day after it ends (so the bets have settled).
 *  - special:  "Champions League special": a winning bet with every pick in the league earns an extra share of its profit.
 * Every payment has a fixed id, so nothing is paid twice.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { get, isConflict, list, newId, nowIso, op, Q, tableName, transact, update, ttl, forget, type Op } from "./appwrite.ts";
import { freeBetOps } from "./promos.ts";
import { sql } from "./sql.ts";

export type PromoKind = "acca_x" | "cashback" | "special";
export type PromoParams = { mult?: number; pct?: number; cap?: number; minStake?: number; league?: string; bonusPct?: number };
type Row0 = { title: string; kind: string; banner: string | null; starts_at: string; ends_at: string; active: boolean | null; params: string; paid_at: string | null; created_at: string };
export type Promo = { id: string; title: string; kind: PromoKind; banner: string; startsAt: string; endsAt: string; active: boolean; params: PromoParams; paidAt: string | null; state: "upcoming" | "live" | "ended" | "stopped" };

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const KINDS: PromoKind[] = ["acca_x", "cashback", "special"];

function view(r: Row0 & { $id: string }, now = Date.now()): Promo {
  const s = new Date(r.starts_at).getTime(), e = new Date(r.ends_at).getTime();
  let params: PromoParams = {};
  try {
    params = JSON.parse(r.params) as PromoParams;
  } catch {
    /* empty */
  }
  return {
    id: r.$id, title: r.title, kind: (KINDS.includes(r.kind as PromoKind) ? r.kind : "acca_x") as PromoKind, banner: r.banner ?? "", startsAt: r.starts_at, endsAt: r.ends_at,
    active: Boolean(r.active), params, paidAt: r.paid_at,
    state: !r.active ? "stopped" : now < s ? "upcoming" : now < e ? "live" : "ended",
  };
}

export async function listPromos(limit = 50): Promise<Promo[]> {
  const { rows } = await list<Row0>("promos", [Q.desc("starts_at"), Q.limit(limit)]);
  return rows.map((r) => view(r));
}

/** Promotions running right now (cached for a few seconds: read on every bet). */
export const livePromos = (): Promise<Promo[]> =>
  ttl("livePromos", 10_000, async () => {
    const now = nowIso();
    const { rows } = await list<Row0>("promos", [Q.equal("active", true), Q.lt("starts_at", now), Q.gt("ends_at", now), Q.limit(20)]);
    return rows.map((r) => view(r));
  });

/** The accumulator boost top % with any running Acca Boost Bonanza applied (the biggest multiplier wins; at most 1000%). */
export async function effectiveBoostTop(base: number): Promise<number> {
  const mult = Math.max(1, ...(await livePromos()).filter((p) => p.kind === "acca_x").map((p) => p.params.mult ?? 1));
  return Math.min(1000, Math.round(base * mult));
}

/** League specials running now, in the shape the betting engine takes. */
export async function liveSpecials(): Promise<{ id: string; league: string; bps: number }[]> {
  return (await livePromos()).filter((p) => p.kind === "special" && p.params.league && p.params.bonusPct).map((p) => ({ id: p.id, league: p.params.league!, bps: Math.round(p.params.bonusPct! * 100) }));
}

export type PromoInput = { title: string; kind: string; banner: string; startsAt: string; endsAt: string; params: PromoParams };

export async function createPromo(input: PromoInput, adminId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const title = input.title.trim().replace(/\s+/g, " ");
  if (title.length < 3 || title.length > 80) return { ok: false, error: "Give the promotion a title of 3 to 80 characters." };
  if (!KINDS.includes(input.kind as PromoKind)) return { ok: false, error: "Choose the kind of promotion." };
  const s = new Date(input.startsAt), e = new Date(input.endsAt);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) return { ok: false, error: "The end must be after the start." };
  if (e.getTime() - s.getTime() > 62 * 86_400_000) return { ok: false, error: "A promotion can run for up to 2 months." };
  if (e.getTime() < Date.now()) return { ok: false, error: "The end time has already passed." };
  const p = input.params;
  const params: PromoParams = {};
  if (input.kind === "acca_x") {
    if (!p.mult || p.mult < 1.1 || p.mult > 5) return { ok: false, error: "Choose a boost multiplier between 1.1 and 5 (2 = double boosts)." };
    params.mult = Math.round(p.mult * 10) / 10;
  } else if (input.kind === "cashback") {
    if (!p.pct || p.pct < 1 || p.pct > 50) return { ok: false, error: "Cashback must be between 1% and 50%." };
    if (!p.cap || p.cap < 100 * 100) return { ok: false, error: "Set the most one member can get back (at least ₦100)." };
    params.pct = p.pct;
    params.cap = p.cap;
    params.minStake = Math.max(0, p.minStake ?? 0);
    if (p.league?.trim()) params.league = p.league.trim().slice(0, 60);
  } else {
    if (!p.league?.trim() || p.league.trim().length < 3) return { ok: false, error: "Enter the league, as it appears on the Sports page (e.g. Champions League)." };
    if (!p.bonusPct || p.bonusPct < 1 || p.bonusPct > 100) return { ok: false, error: "The extra winnings must be between 1% and 100%." };
    params.league = p.league.trim().slice(0, 60);
    params.bonusPct = p.bonusPct;
  }
  await transact([
    op.create("promos", newId(), { title, kind: input.kind, banner: input.banner.trim().slice(0, 200) || null, starts_at: s.toISOString(), ends_at: e.toISOString(), active: true, params: JSON.stringify(params), paid_at: null, created_by: adminId, created_at: nowIso() }),
  ]);
  forget("livePromos");
  return { ok: true };
}

export async function stopPromo(id: string): Promise<boolean> {
  if (!(await get("promos", id))) return false;
  await update("promos", id, { active: false });
  forget("livePromos");
  return true;
}

/** What members see about a promotion, in one line. */
export function describePromo(p: Pick<Promo, "kind" | "params">): string {
  if (p.kind === "acca_x") return `Accumulator boosts ×${p.params.mult} (up to ${Math.min(1000, Math.round(200 * (p.params.mult ?? 1)))}% extra winnings on 20 picks)`;
  if (p.kind === "cashback") return `${p.params.pct}% of your net sports losses back as a free bet, up to ${naira(p.params.cap ?? 0)}${p.params.league ? ` (${p.params.league} bets)` : ""}${p.params.minStake ? `, if you stake ${naira(p.params.minStake)} or more` : ""}`;
  return `+${p.params.bonusPct}% extra winnings on winning bets where every pick is ${p.params.league}`;
}

/** Pay cashback for promotions that ended over a day ago (their bets have settled). Safe to run often. */
export async function payCashbacks(minOdds: number, days: number): Promise<number> {
  const { rows } = await list<Row0>("promos", [Q.equal("kind", "cashback"), Q.isNull("paid_at"), Q.lt("ends_at", new Date(Date.now() - 86_400_000).toISOString()), Q.limit(10)]);
  let paid = 0;
  for (const r of rows) {
    const p = view(r);
    if (!r.active) {
      await update("promos", r.$id, { paid_at: nowIso() });
      continue;
    }
    const league = p.params.league ? `%${p.params.league.toLowerCase()}%` : null;
    const q = await sql<{ user_id: string; staked: number; returned: number }>(
      `SELECT b.user_id, SUM(b.stake)::bigint AS staked, SUM(COALESCE(b.payout, 0))::bigint AS returned
         FROM ${tableName("bets")} b
        WHERE b.wallet = 'real' AND b.status IN ('won', 'lost', 'cashed', 'void') AND b.free_bet_id IS NULL AND b.group_id IS NULL
          AND b.created_at >= $1 AND b.created_at < $2
          ${league ? `AND NOT EXISTS (SELECT 1 FROM ${tableName("bet_legs")} l JOIN ${tableName("fixtures")} f ON f.id = l.fixture_id WHERE l.bet_id = b.id AND LOWER(f.league) NOT LIKE $3)` : ""}
        GROUP BY b.user_id`,
      league ? [p.startsAt, p.endsAt, league] : [p.startsAt, p.endsAt],
    );
    const ops: Op[] = [op.update("promos", r.$id, { paid_at: nowIso() })];
    for (const x of q.rows) {
      const staked = Number(x.staked), lost = staked - Number(x.returned);
      if (staked < (p.params.minStake ?? 0) || lost <= 0) continue;
      const amount = Math.min(p.params.cap ?? 0, Math.floor((lost * (p.params.pct ?? 0)) / 100 / 100) * 100);
      if (amount < 100) continue;
      ops.push(...freeBetOps({ userId: x.user_id, amount, minOdds, days, source: "promo", note: `Cashback · ${p.title}` }, `fc${r.$id}${x.user_id}`.slice(0, 80)));
      paid++;
    }
    try {
      await transact(ops);
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
  }
  return paid;
}
