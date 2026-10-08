/**
 * Free bets: a stake the house pays for. If the bet wins the member keeps the winnings (not the stake); if it loses nothing
 * is owed. Each free bet has a minimum total odds and an expiry date, which are its wagering rules.
 *
 * Plain TypeScript with explicit .ts imports (like betting.ts) so it runs inside Next.js and from Node scripts/tests.
 * Never import this from a client component.
 */
import { isConflict, list, newId, nowIso, op, Q, tableName, transact, type Op } from "./appwrite.ts";
import { sql } from "./sql.ts";
import type { FreeBetRow } from "./betting.ts";

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const DAY = 86_400_000;

export type FreeBetGrant = {
  userId: string; amount: number; minOdds: number; days: number; source: "welcome" | "admin" | "promo" | "gift" | "coins"; note?: string; grantedBy?: string | null;
  /** The deposit bonus campaign it comes from. */
  campaignId?: string | null;
};

/** The operations that give a member a free bet and tell them. Add your audit row and run them in one transaction. */
export function freeBetOps(g: FreeBetGrant, rowId = newId()): Op[] {
  const now = nowIso();
  return [
    op.create("free_bets", rowId, {
      user_id: g.userId, amount: g.amount, status: "available", min_odds: g.minOdds, expires_at: new Date(Date.now() + g.days * DAY).toISOString(), source: g.source,
      note: g.note?.slice(0, 200) || null, bet_id: null, granted_by: g.grantedBy ?? null, created_at: now, campaign_id: g.campaignId ?? null,
    }),
    op.create("notifications", newId(), {
      user_id: g.userId, title: `You have a ${naira(g.amount)} free bet`,
      body: `Use it on any bet with total odds of ${(g.minOdds / 100).toFixed(2)} or more within ${g.days} day${g.days === 1 ? "" : "s"}. If it wins you keep the winnings. Choose it in your bet slip.`,
      read_at: null, created_at: now,
    }),
  ];
}

/**
 * Give the welcome free bet after a member's first qualifying deposit. Safe to call after every deposit: the row id is
 * derived from the member, so it can only ever be given once. Never throws, so it can't break the deposit that triggered it.
 * Amounts are kobo. `amount` 0 switches the offer off.
 */
export async function grantWelcomeFreeBet(userId: string, cfg: { amount: number; minOdds: number; days: number; minDeposit: number }, audit?: (action: string, target: string) => Op | null): Promise<boolean> {
  try {
    if (cfg.amount <= 0) return false;
    const r = await sql<{ n: number }>(
      `SELECT COUNT(*)::bigint AS n FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND wallet = 'funding' AND status = 'completed' AND kind IN ('deposit', 'crypto_deposit') AND amount >= $2`,
      [userId, cfg.minDeposit],
    );
    if (Number(r.rows[0]?.n ?? 0) < 1) return false;
    const a = audit?.(`gave the welcome free bet (${naira(cfg.amount)}) to ${userId}`, userId);
    await transact([...freeBetOps({ userId, amount: cfg.amount, minOdds: cfg.minOdds, days: cfg.days, source: "welcome", note: "Welcome free bet" }, `fbw${userId}`), ...(a ? [a] : [])]);
    return true;
  } catch (e) {
    if (!isConflict(e)) console.error("[promos] could not give the welcome free bet", e);
    return false;
  }
}

export type FreeBetView = { id: string; amount: number; minOdds: number; expiresAt: string; status: "available" | "used" | "expired" | "cancelled"; note: string | null };

/** A member's free bets, newest first. One whose date has passed shows as expired (and is marked so). */
export async function listFreeBets(userId: string, limit = 30): Promise<FreeBetView[]> {
  const { rows } = await list<FreeBetRow>("free_bets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  const now = Date.now();
  const lapsed = rows.filter((r) => r.status === "available" && new Date(r.expires_at).getTime() <= now);
  if (lapsed.length) await transact(lapsed.map((r) => op.update("free_bets", r.$id, { status: "expired" }))).catch(() => {});
  return rows.map((r) => ({
    id: r.$id, amount: r.amount, minOdds: r.min_odds, expiresAt: r.expires_at, note: r.note,
    status: lapsed.includes(r) ? "expired" : (r.status as FreeBetView["status"]),
  }));
}

// ---------- Deposit bonus campaigns ----------

export type CampaignRow = {
  name: string; kind: string; percent: number; max_bonus: number; min_deposit: number; min_odds: number; days: number; per_member: number;
  starts_at: string; ends_at: string; active: boolean | null; created_by: string | null; created_at: string;
};
export type CampaignView = {
  id: string; name: string; kind: "first" | "reload"; percent: number; maxBonus: number; minDeposit: number; minOdds: number; days: number; perMember: number;
  startsAt: string; endsAt: string; live: boolean;
};
const toView = (c: CampaignRow & { $id: string }, now = Date.now()): CampaignView => ({
  id: c.$id, name: c.name, kind: c.kind === "first" ? "first" : "reload", percent: c.percent, maxBonus: c.max_bonus, minDeposit: c.min_deposit, minOdds: c.min_odds, days: c.days,
  perMember: c.per_member, startsAt: c.starts_at, endsAt: c.ends_at, live: Boolean(c.active) && new Date(c.starts_at).getTime() <= now && new Date(c.ends_at).getTime() > now,
});

/** "100% of your first deposit, up to ₦10,000, as a free bet" */
export const describeCampaign = (c: CampaignView) => `${c.percent}% of ${c.kind === "first" ? "your first deposit" : "your deposit"}, up to ${naira(c.maxBonus)}, as a free bet`;

/** Campaigns running now. With a member, first-deposit offers are left out once they have deposited. */
export async function liveCampaigns(userId?: string): Promise<CampaignView[]> {
  const { rows } = await list<CampaignRow>("bonus_campaigns", [Q.equal("active", true), Q.gt("ends_at", nowIso()), Q.desc("created_at"), Q.limit(20)]);
  const live = rows.map((r) => toView(r)).filter((c) => c.live);
  if (!userId || !live.some((c) => c.kind === "first")) return live;
  const r = await sql<{ n: number }>(
    `SELECT COUNT(*)::bigint AS n FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND wallet = 'funding' AND status = 'completed' AND kind IN ('deposit', 'crypto_deposit') AND amount > 0`,
    [userId],
  );
  return Number(r.rows[0]?.n ?? 0) > 0 ? live.filter((c) => c.kind !== "first") : live;
}

export async function listCampaigns(): Promise<(CampaignView & { active: boolean; upcoming: boolean; stoppable: boolean; given: number; total: number })[]> {
  const { rows } = await list<CampaignRow>("bonus_campaigns", [Q.desc("created_at"), Q.limit(30)]);
  if (!rows.length) return [];
  const r = await sql<{ campaign_id: string; n: number; total: number }>(
    `SELECT campaign_id, COUNT(*)::bigint AS n, COALESCE(SUM(amount), 0)::bigint AS total FROM ${tableName("free_bets")} WHERE campaign_id = ANY($1) GROUP BY campaign_id`,
    [rows.map((c) => c.$id)],
  );
  const stats = new Map(r.rows.map((x) => [x.campaign_id, x]));
  const now = Date.now();
  return rows.map((c) => ({
    ...toView(c, now), active: Boolean(c.active), upcoming: Boolean(c.active) && new Date(c.starts_at).getTime() > now, stoppable: Boolean(c.active) && new Date(c.ends_at).getTime() > now,
    given: Number(stats.get(c.$id)?.n ?? 0), total: Number(stats.get(c.$id)?.total ?? 0),
  }));
}

/**
 * After a deposit is credited: give every live campaign's bonus that the member's newest deposit qualifies for, as a free bet.
 * The free bet's id comes from the campaign and the deposit, so a deposit can never earn the same bonus twice; each campaign also
 * caps how many bonuses one member can get. Never throws, so it can't break the deposit that triggered it.
 */
export async function grantDepositBonuses(userId: string, audit?: (action: string, target: string) => Op | null): Promise<number> {
  try {
    const campaigns = await liveCampaigns();
    if (!campaigns.length) return 0;
    const deposits = await sql<{ id: string; amount: number }>(
      `SELECT id, amount FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND wallet = 'funding' AND status = 'completed' AND kind IN ('deposit', 'crypto_deposit') AND amount > 0 ORDER BY created_at DESC`,
      [userId],
    );
    const latest = deposits.rows[0];
    if (!latest) return 0;
    const amount = Number(latest.amount);
    let given = 0;
    for (const c of campaigns) {
      if (amount < c.minDeposit) continue;
      if (c.kind === "first" && deposits.rows.length !== 1) continue;
      const had = await sql<{ n: number }>(`SELECT COUNT(*)::bigint AS n FROM ${tableName("free_bets")} WHERE user_id = $1 AND campaign_id = $2`, [userId, c.id]);
      if (Number(had.rows[0]?.n ?? 0) >= c.perMember) continue;
      const bonus = Math.min(Math.floor((amount * c.percent) / 100), c.maxBonus);
      if (bonus < 100) continue;
      const a = audit?.(`gave a ${naira(bonus)} deposit bonus (${c.name}) to ${userId}`, userId);
      try {
        await transact([...freeBetOps({ userId, amount: bonus, minOdds: c.minOdds, days: c.days, source: "promo", note: c.name, campaignId: c.id }, `fbc${c.id.slice(0, 16)}${latest.id}`.slice(0, 80)), ...(a ? [a] : [])]);
        given++;
      } catch (e) {
        if (!isConflict(e)) throw e; // Already given for this deposit.
      }
    }
    return given;
  } catch (e) {
    console.error("[promos] could not give deposit bonuses", e);
    return 0;
  }
}

export type CampaignInput = { name: string; kind: string; percent: number; maxBonus: number; minDeposit: number; minOdds: number; days: number; perMember: number; startsAt: string; endsAt: string };

/** Check a new campaign. Returns the row to save, or what is wrong in words an admin understands. */
export function checkCampaign(c: CampaignInput): { row: Omit<CampaignRow, "created_by" | "created_at" | "active"> } | { error: string } {
  const name = c.name.trim().replace(/\s+/g, " ");
  if (name.length < 3 || name.length > 80) return { error: "Give the campaign a name of 3 to 80 characters." };
  if (c.kind !== "first" && c.kind !== "reload") return { error: "Choose first deposit or every deposit." };
  if (!Number.isInteger(c.percent) || c.percent < 1 || c.percent > 200) return { error: "The bonus must be 1% to 200% of the deposit." };
  if (!Number.isInteger(c.maxBonus) || c.maxBonus < 100_00 || c.maxBonus > 10_000_000_00) return { error: "Set a largest bonus of at least ₦100." };
  if (!Number.isInteger(c.minDeposit) || c.minDeposit < 0) return { error: "The smallest deposit must be a whole naira amount." };
  if (!Number.isInteger(c.minOdds) || c.minOdds < 101 || c.minOdds > 10_000) return { error: "Minimum odds must be between 1.01 and 100." };
  if (!Number.isInteger(c.days) || c.days < 1 || c.days > 90) return { error: "The free bet must last 1 to 90 days." };
  if (!Number.isInteger(c.perMember) || c.perMember < 1 || c.perMember > 100) return { error: "Bonuses per member must be 1 to 100." };
  const s = new Date(c.startsAt).getTime();
  const e = new Date(c.endsAt).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return { error: "The end date must be after the start date." };
  if (e <= Date.now()) return { error: "The end date has already passed." };
  return {
    row: {
      name, kind: c.kind, percent: c.percent, max_bonus: c.maxBonus, min_deposit: c.minDeposit, min_odds: c.minOdds, days: c.days, per_member: c.kind === "first" ? 1 : c.perMember,
      starts_at: new Date(s).toISOString(), ends_at: new Date(e).toISOString(),
    },
  };
}
