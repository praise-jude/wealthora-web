import "server-only";
import { get, listAll, newId, nowIso, op, Q, tableName, transact, ttl, forget, withLock } from "./appwrite";
import { realBalance } from "./betting";
import { storeImage } from "./media";
import { sql } from "./sql";

/**
 * Adverts for local businesses (Admin → Adverts, members book them under Dashboard → Advertise).
 *
 * A business picks a spot and a number of weeks, uploads its banner and pays from its wallet (ledger adp<id>). The advert waits for
 * an admin: approved, it shows from then until the weeks are up; rejected, the money goes back (ledger adr<id>, once). An admin
 * can take a live advert down early: the unused days are refunded (ledger adt<id>, once). At most SLOT_CAP adverts are booked
 * per spot at a time (live or waiting), and the live ones take turns. Clicks go through /ad/<id> so the business sees them.
 * No betting, gambling, loan, crypto-investment or adult adverts: the admin checks each one.
 */
export const AD_SLOTS = {
  home: { name: "Home page", priceKey: "adHomeWeek" },
  matches: { name: "Match pages", priceKey: "adPageWeek" },
  tips: { name: "AI Tips page", priceKey: "adPageWeek" },
} as const;
export type AdSlotKey = keyof typeof AD_SLOTS;
export const SLOT_CAP = 3;
export const MAX_WEEKS = 8;
const WEEK = 7 * 86_400_000;
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;

type AdRow = {
  user_id: string; business: string; headline: string | null; image: string; link: string; slot: string; weeks: number; price: number; status: string;
  starts_at: string | null; ends_at: string | null; note: string | null; clicks: number | null; decided_by: string | null; created_at: string;
};
export type AdView = {
  id: string; userId: string; business: string; headline: string | null; image: string; link: string; slot: AdSlotKey; slotName: string; weeks: number; price: number;
  status: "pending" | "live" | "ended" | "rejected"; startsAt: string | null; endsAt: string | null; note: string | null; clicks: number; createdAt: string;
};
const isSlot = (s: string): s is AdSlotKey => s in AD_SLOTS;
function view(r: { $id: string } & AdRow, now = Date.now()): AdView {
  const slot = isSlot(r.slot) ? r.slot : "home";
  // A live advert past its end date counts as ended.
  const status = r.status === "live" && r.ends_at && Date.parse(r.ends_at) <= now ? "ended" : (r.status as AdView["status"]);
  return {
    id: r.$id, userId: r.user_id, business: r.business, headline: r.headline, image: r.image, link: r.link, slot, slotName: AD_SLOTS[slot].name, weeks: r.weeks, price: r.price,
    status, startsAt: r.starts_at, endsAt: r.ends_at, note: r.note, clicks: r.clicks ?? 0, createdAt: r.created_at,
  };
}

/** Adverts booked in a spot now (live and not finished, or waiting for an admin). */
async function booked(slot: AdSlotKey, now = Date.now()): Promise<number> {
  const r = await sql<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM ${tableName("ads")} WHERE slot = $1 AND (status = 'pending' OR (status = 'live' AND ends_at > $2))`,
    [slot, new Date(now).toISOString()],
  );
  return r.rows[0]?.n ?? 0;
}

/** Spots still free, per spot (for the booking form). */
export async function freeSpots(): Promise<Record<AdSlotKey, number>> {
  const out = {} as Record<AdSlotKey, number>;
  for (const k of Object.keys(AD_SLOTS) as AdSlotKey[]) out[k] = Math.max(0, SLOT_CAP - (await booked(k)));
  return out;
}

/** Book and pay for an advert. `weekPrice` in kobo for the chosen spot (0 = not sold). */
export async function bookAd(
  userId: string,
  input: { business: string; headline: string; link: string; slot: string; weeks: number; image: File | null },
  weekPrice: number,
): Promise<{ ok: true; message: string; id: string } | { ok: false; error: string }> {
  if (!isSlot(input.slot)) return { ok: false, error: "Pick where your advert should show." };
  if (!(weekPrice > 0)) return { ok: false, error: "That spot isn't for sale right now." };
  const business = input.business.trim().replace(/\s+/g, " ");
  if (business.length < 2 || business.length > 80) return { ok: false, error: "Enter your business name." };
  const headline = input.headline.trim().replace(/\s+/g, " ");
  if (headline.length > 120) return { ok: false, error: "Keep the line under the banner to 120 characters." };
  const link = input.link.trim();
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return { ok: false, error: "Enter your website, WhatsApp or Instagram link, starting with https://" };
  }
  if (u.protocol !== "https:" || link.length > 300) return { ok: false, error: "The link must start with https:// (up to 300 characters)." };
  const weeks = Math.round(input.weeks);
  if (!(weeks >= 1 && weeks <= MAX_WEEKS)) return { ok: false, error: `Book 1 to ${MAX_WEEKS} weeks.` };
  if (!input.image || input.image.size === 0) return { ok: false, error: "Upload your banner (JPG, PNG or WebP, wide, under 4 MB)." };
  const price = weekPrice * weeks;
  if ((await realBalance(userId)) < price) return { ok: false, error: `${weeks} week${weeks === 1 ? "" : "s"} costs ${naira(price)}. Add money to your wallet first.` };
  if ((await booked(input.slot)) >= SLOT_CAP) return { ok: false, error: `${AD_SLOTS[input.slot].name} is fully booked right now. Try another spot, or check back in a few days.` };
  const up = await storeImage(input.image);
  if (!up.ok) return { ok: false, error: up.error };

  const id = newId();
  const slot = input.slot;
  const err = await withLock(`funding:${userId}`, async (): Promise<string | null> => {
    const balance = await realBalance(userId);
    if (balance < price) return `${weeks} week${weeks === 1 ? "" : "s"} costs ${naira(price)}; your wallet has ${naira(balance)}.`;
    const at = nowIso();
    await transact([
      op.create("ads", id, {
        user_id: userId, business, headline: headline || null, image: up.url, link, slot, weeks, price, status: "pending", starts_at: null, ends_at: null, note: null, clicks: 0,
        decided_by: null, created_at: at,
      }),
      op.create("ledger_entries", `adp${id}`, { user_id: userId, wallet: "funding", amount: -price, kind: "ad_payment", status: "completed", ref: `AD-${id.slice(0, 8).toUpperCase()}`, description: `Advert: ${AD_SLOTS[slot].name}, ${weeks} week${weeks === 1 ? "" : "s"} · ${business}`.slice(0, 290), provider: "wealthora", created_at: at }),
    ]);
    return null;
  });
  if (err) return { ok: false, error: err };
  return { ok: true, id, message: `Booked and paid ${naira(price)}. We'll check your advert (usually within a day); it starts showing as soon as it's approved, and if we can't accept it the money comes straight back.` };
}

export async function myAds(userId: string): Promise<AdView[]> {
  const rows = await listAll<AdRow>("ads", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(50)]);
  return rows.map((r) => view(r));
}

/** For Admin: waiting first, then live, then the latest finished. */
export async function adminAds(): Promise<{ pending: AdView[]; live: AdView[]; past: AdView[]; income30: number; incomeAll: number }> {
  const rows = (await listAll<AdRow>("ads", [Q.desc("created_at"), Q.limit(300)])).map((r) => view(r));
  const money = await sql<{ d30: number; all: number }>(
    `SELECT COALESCE(-SUM(amount) FILTER (WHERE created_at > $1), 0)::bigint AS d30, COALESCE(-SUM(amount), 0)::bigint AS all FROM ${tableName("ledger_entries")}
      WHERE kind IN ('ad_payment', 'ad_refund') AND status = 'completed'`,
    [new Date(Date.now() - 30 * 86_400_000).toISOString()],
  );
  return {
    pending: rows.filter((a) => a.status === "pending").reverse(),
    live: rows.filter((a) => a.status === "live"),
    past: rows.filter((a) => a.status === "ended" || a.status === "rejected").slice(0, 30),
    income30: Number(money.rows[0]?.d30 ?? 0),
    incomeAll: Number(money.rows[0]?.all ?? 0),
  };
}

const notifyOp = (userId: string, title: string, body: string) => op.create("notifications", newId(), { user_id: userId, title, body: body.slice(0, 500), read_at: null, created_at: nowIso() });

/** Admin: approve (starts now) or reject (refund) a waiting advert. */
export async function decideAd(id: string, approve: boolean, adminId: string, note: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const reason = note.trim().replace(/\s+/g, " ").slice(0, 300);
  if (!approve && reason.length < 3) return { ok: false, error: "Say why it was turned down: the business sees this." };
  return withLock(`ad:${id}`, async () => {
    const a = await get<AdRow>("ads", id);
    if (!a) return { ok: false as const, error: "That advert wasn't found." };
    if (a.status !== "pending") return { ok: false as const, error: "That advert was already decided." };
    const at = nowIso();
    if (approve) {
      const ends = new Date(Date.now() + a.weeks * WEEK).toISOString();
      await transact([
        op.update("ads", id, { status: "live", starts_at: at, ends_at: ends, note: reason || null, decided_by: adminId }),
        notifyOp(a.user_id, "Your advert is live", `${a.business} now shows on our ${AD_SLOTS[isSlot(a.slot) ? a.slot : "home"].name.toLowerCase()} until ${new Date(ends).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long" })}. See its clicks under Advertise.`),
      ]);
      forget("ads:live");
      return { ok: true as const, message: `${a.business}'s advert is live.` };
    }
    await transact([
      op.update("ads", id, { status: "rejected", note: reason, decided_by: adminId }),
      op.create("ledger_entries", `adr${id}`, { user_id: a.user_id, wallet: "funding", amount: a.price, kind: "ad_refund", status: "completed", ref: `AD-${id.slice(0, 8).toUpperCase()}-R`, description: `Refund: advert not accepted · ${a.business}`.slice(0, 290), provider: "wealthora", created_at: at }),
      notifyOp(a.user_id, "Your advert wasn't accepted", `We couldn't accept the advert for ${a.business}: ${reason}. ${naira(a.price)} is back in your wallet; you're welcome to book again with changes.`),
    ]);
    return { ok: true as const, message: `Turned down and ${naira(a.price)} refunded.` };
  });
}

/** Admin: take a live advert down now and refund the unused days. */
export async function takeDownAd(id: string, adminId: string, note: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const reason = note.trim().replace(/\s+/g, " ").slice(0, 300);
  if (reason.length < 3) return { ok: false, error: "Say why it's being taken down: the business sees this." };
  return withLock(`ad:${id}`, async () => {
    const a = await get<AdRow>("ads", id);
    const now = Date.now();
    if (!a || a.status !== "live" || !a.ends_at || !a.starts_at || Date.parse(a.ends_at) <= now) return { ok: false as const, error: "That advert isn't live." };
    const total = Date.parse(a.ends_at) - Date.parse(a.starts_at);
    const refund = Math.floor((a.price * Math.max(0, Date.parse(a.ends_at) - now)) / total);
    await transact([
      op.update("ads", id, { status: "ended", ends_at: nowIso(), note: reason, decided_by: adminId }),
      ...(refund > 0
        ? [op.create("ledger_entries", `adt${id}`, { user_id: a.user_id, wallet: "funding", amount: refund, kind: "ad_refund", status: "completed", ref: `AD-${id.slice(0, 8).toUpperCase()}-T`, description: `Refund: unused advert days · ${a.business}`.slice(0, 290), provider: "wealthora", created_at: nowIso() })]
        : []),
      notifyOp(a.user_id, "Your advert was taken down", `The advert for ${a.business} was taken down: ${reason}.${refund > 0 ? ` ${naira(refund)} for the unused days is back in your wallet.` : ""}`),
    ]);
    forget("ads:live");
    return { ok: true as const, message: `Taken down${refund > 0 ? `; ${naira(refund)} refunded` : ""}.` };
  });
}

/** The live adverts (cached for a minute). */
const liveAds = () =>
  ttl("ads:live", 60_000, async () => {
    const rows = await listAll<AdRow>("ads", [Q.equal("status", "live"), Q.gt("ends_at", nowIso()), Q.limit(100)]);
    return rows.map((r) => view(r)).filter((a) => a.status === "live");
  });

/** One live advert for a spot (they take turns), or null. */
export async function adFor(slot: AdSlotKey): Promise<AdView | null> {
  const ads = (await liveAds()).filter((a) => a.slot === slot);
  return ads.length ? ads[Math.floor(Math.random() * ads.length)]! : null;
}

/** A click on an advert: count it and return where to send the visitor. */
export async function adClick(id: string): Promise<string | null> {
  if (!/^[A-Za-z0-9]{1,40}$/.test(id)) return null;
  const a = await get<AdRow>("ads", id);
  if (!a || !/^https:\/\//.test(a.link)) return null;
  await sql(`UPDATE ${tableName("ads")} SET clicks = COALESCE(clicks, 0) + 1 WHERE id = $1`, [id]).catch(() => {});
  return a.link;
}
