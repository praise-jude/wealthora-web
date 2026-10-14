/**
 * Safer-gambling tools a member sets for themselves: deposit, stake and loss limits, time-outs and self-exclusion.
 *
 * Rules (the usual ones regulators expect):
 *  - Making a limit stricter applies at once. Raising or removing one only applies after a 24-hour cooling-off.
 *  - A time-out or self-exclusion can be made longer but never shorter, and nobody can lift it early from the app.
 *  - While it runs the member can't bet or deposit. They can always withdraw and cash out.
 *
 * Plain TypeScript with explicit .ts imports (like betting.ts) so it runs inside Next.js and from Node scripts/tests.
 * Never import this from a client component.
 */
import { create, get, isConflict, nowIso, tableName, update, withLock } from "./appwrite.ts";
import { sql } from "./sql.ts";

export const LIMIT_KEYS = ["deposit_day", "deposit_week", "deposit_month", "stake_day", "loss_week"] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];
export const LIMIT_LABEL: Record<LimitKey, string> = {
  deposit_day: "Deposit limit per day",
  deposit_week: "Deposit limit per week",
  deposit_month: "Deposit limit per month",
  stake_day: "Stake limit per day",
  loss_week: "Loss limit per week",
};
export const COOLING_OFF_MS = 24 * 3_600_000;
const DAY = 86_400_000;
/** Largest limit that can be set (₦1 billion), in kobo. */
export const MAX_LIMIT = 1_000_000_000 * 100;

export const TIMEOUT_DAYS = [1, 7, 30] as const;
export const EXCLUSION_DAYS = [183, 365, 1825] as const;

type Row = Record<LimitKey, number | null> & { pending: string | null; exclude_until: string | null; exclude_kind: string | null; updated_at: string };
export type Pending = Partial<Record<LimitKey, { value: number | null; at: string }>>;
export type RgState = {
  limits: Record<LimitKey, number | null>;
  pending: Pending;
  /** When the current time-out or self-exclusion ends, or null. */
  excludeUntil: string | null;
  excludeKind: "timeout" | "exclusion" | null;
  excluded: boolean;
};

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const until = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: process.env.NEXT_PUBLIC_APP_TIMEZONE ?? "Africa/Lagos" });

function parsePending(text: string | null): Pending {
  if (!text) return {};
  try {
    const p = JSON.parse(text) as Pending;
    return p && typeof p === "object" ? p : {};
  } catch {
    return {};
  }
}

async function load(userId: string): Promise<Row> {
  const row = await get<Row>("rg_limits", userId);
  if (row) return row;
  const blank = { deposit_day: null, deposit_week: null, deposit_month: null, stake_day: null, loss_week: null, pending: null, exclude_until: null, exclude_kind: null, updated_at: nowIso() };
  try {
    await create("rg_limits", userId, blank);
  } catch (e) {
    if (!isConflict(e)) throw e;
    return (await get<Row>("rg_limits", userId)) ?? blank;
  }
  return blank;
}

/** The member's limits right now. Increases whose cooling-off has ended are applied here. */
export async function getRg(userId: string): Promise<RgState> {
  const row = await load(userId);
  const pending = parsePending(row.pending);
  const limits = Object.fromEntries(LIMIT_KEYS.map((k) => [k, row[k] ?? null])) as Record<LimitKey, number | null>;
  const now = Date.now();
  const due = LIMIT_KEYS.filter((k) => pending[k] && new Date(pending[k]!.at).getTime() <= now);
  if (due.length) {
    const patch: Record<string, unknown> = {};
    for (const k of due) {
      limits[k] = pending[k]!.value;
      patch[k] = pending[k]!.value;
      delete pending[k];
    }
    patch.pending = Object.keys(pending).length ? JSON.stringify(pending) : null;
    patch.updated_at = nowIso();
    await update("rg_limits", userId, patch).catch(() => {});
  }
  const live = row.exclude_until && new Date(row.exclude_until).getTime() > now ? row.exclude_until : null;
  return { limits, pending, excludeUntil: live, excludeKind: live ? (row.exclude_kind === "exclusion" ? "exclusion" : "timeout") : null, excluded: Boolean(live) };
}

export type RgResult = { ok: true; message: string } | { ok: false; error: string };

/** Set, change or remove (value null) one limit. Amounts are kobo. */
export async function setLimit(userId: string, key: LimitKey, value: number | null): Promise<RgResult> {
  if (!LIMIT_KEYS.includes(key)) return { ok: false, error: "Unknown limit." };
  if (value !== null && (!Number.isInteger(value) || value < 100 * 100 || value > MAX_LIMIT)) return { ok: false, error: "Enter a limit of at least ₦100." };
  return withLock(`rg:${userId}`, async (): Promise<RgResult> => {
    const state = await getRg(userId);
    const current = state.limits[key];
    const pending = { ...state.pending };
    const label = LIMIT_LABEL[key];
    const stricter = value !== null && (current === null || value < current);
    if (value === current) {
      if (!pending[key]) return { ok: true, message: "Nothing changed." };
      delete pending[key];
      await update("rg_limits", userId, { pending: Object.keys(pending).length ? JSON.stringify(pending) : null, updated_at: nowIso() });
      return { ok: true, message: `${label}: the change that was waiting has been cancelled.` };
    }
    if (stricter) {
      delete pending[key];
      await update("rg_limits", userId, { [key]: value, pending: Object.keys(pending).length ? JSON.stringify(pending) : null, updated_at: nowIso() });
      return { ok: true, message: `${label} set to ${naira(value!)}. It applies from now.` };
    }
    const at = new Date(Date.now() + COOLING_OFF_MS).toISOString();
    pending[key] = { value, at };
    await update("rg_limits", userId, { pending: JSON.stringify(pending), updated_at: nowIso() });
    return { ok: true, message: `${label} will ${value === null ? "be removed" : `go up to ${naira(value)}`} on ${until(at)}. Until then your current limit of ${naira(current!)} stays.` };
  });
}

/** Start a time-out (1, 7 or 30 days) or a self-exclusion (6 months, 1 year, 5 years). It can only ever be made longer. */
export async function startBreak(userId: string, kind: "timeout" | "exclusion", days: number): Promise<RgResult> {
  const allowed: readonly number[] = kind === "timeout" ? TIMEOUT_DAYS : EXCLUSION_DAYS;
  if (!allowed.includes(days)) return { ok: false, error: "Choose one of the listed periods." };
  return withLock(`rg:${userId}`, async (): Promise<RgResult> => {
    const state = await getRg(userId);
    const end = new Date(Date.now() + days * DAY).toISOString();
    if (state.excludeUntil && new Date(state.excludeUntil).getTime() >= new Date(end).getTime()) {
      return { ok: false, error: `You already have a break running until ${until(state.excludeUntil)}. It can be made longer, not shorter.` };
    }
    const nextKind = kind === "exclusion" || state.excludeKind === "exclusion" ? "exclusion" : "timeout";
    await update("rg_limits", userId, { exclude_until: end, exclude_kind: nextKind, updated_at: nowIso() });
    return { ok: true, message: `${nextKind === "exclusion" ? "Self-exclusion" : "Time-out"} started. You can't bet or deposit until ${until(end)}. You can still withdraw your money.` };
  });
}

const excludedMessage = (s: RgState, doing: string) =>
  `You can't ${doing} until ${until(s.excludeUntil!)} because your ${s.excludeKind === "exclusion" ? "self-exclusion" : "time-out"} is running. You can still withdraw.`;

/**
 * Why this stake isn't allowed, or null when it is. `mode` is the money the bet uses ("real" or "demo"): limits are counted
 * per kind of money. A free bet isn't the member's own money, so only a time-out or self-exclusion stops it.
 */
export async function rgBetBlock(userId: string, mode: "real" | "demo", stake: number, freeBet = false): Promise<string | null> {
  const s = await getRg(userId);
  if (s.excluded) return excludedMessage(s, "place bets");
  if (freeBet) return null;
  if (s.limits.stake_day !== null) {
    const r = await sql<{ n: number }>(
      // Sportsbook, Virtual Football, Rocket and the instant games all count towards the limit.
      `SELECT (
         (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("bets")} WHERE user_id = $1 AND COALESCE(wallet, 'demo') = $2 AND free_bet_id IS NULL AND status NOT IN ('void', 'edited') AND group_id IS NULL AND created_at > $3)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(amount), 0) FROM ${tableName("group_shares")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("virtual_bets")} WHERE user_id = $1 AND wallet = $2 AND created_at > $3)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("crash_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("jet_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("danfo_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("game_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("mines_games")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("card_games")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("lotto_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("bb_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("vr_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("cup_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("keno_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("wheel_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("tn_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("l90_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("bx_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("ay_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("sp_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(fee), 0) FROM ${tableName("fantasy_entries")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("iv_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       )::bigint AS n`,
      [userId, mode, new Date(Date.now() - DAY).toISOString()],
    );
    const used = Number(r.rows[0]?.n ?? 0);
    if (used + stake > s.limits.stake_day) {
      const left = Math.max(0, s.limits.stake_day - used);
      return `This stake would take you over your daily stake limit of ${naira(s.limits.stake_day)}. ${left > 0 ? `You can still stake ${naira(left)} in this 24 hours.` : "You have reached it for this 24 hours."}`;
    }
  }
  if (s.limits.loss_week !== null) {
    // Money put on bets in the last 7 days, less what those bets have paid back. Open bets count as at risk.
    const lost = await lossSince(userId, mode, new Date(Date.now() - 7 * DAY).toISOString());
    if (lost + stake > s.limits.loss_week) {
      const left = Math.max(0, s.limits.loss_week - lost);
      return `This stake would take you over your weekly loss limit of ${naira(s.limits.loss_week)}. ${left > 0 ? `You can still stake ${naira(left)}.` : "You have reached it for these 7 days."}`;
    }
  }
  return null;
}

/**
 * Why this deposit isn't allowed, or null when it is. `amount` is kobo of naira; pass null when the naira value isn't known
 * yet (crypto and foreign-currency claims): those are only stopped once a limit has already been reached.
 */
export async function rgDepositBlock(userId: string, amount: number | null): Promise<string | null> {
  const s = await getRg(userId);
  if (s.excluded) return excludedMessage(s, "deposit");
  const windows: [LimitKey, number, string][] = [["deposit_day", 1, "24 hours"], ["deposit_week", 7, "7 days"], ["deposit_month", 30, "30 days"]];
  for (const [key, days, words] of windows) {
    const limit = s.limits[key];
    if (limit === null) continue;
    const r = await sql<{ n: number }>(
      `SELECT COALESCE(SUM(amount), 0)::bigint AS n FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND wallet = 'funding' AND status = 'completed' AND kind IN ('deposit', 'crypto_deposit', 'agent_deposit') AND created_at > $2`,
      [userId, new Date(Date.now() - days * DAY).toISOString()],
    );
    const used = Number(r.rows[0]?.n ?? 0);
    const left = Math.max(0, limit - used);
    if (amount === null ? left <= 0 : used + amount > limit) {
      return `This would take you over the deposit limit you set (${naira(limit)} in any ${words}). ${left > 0 ? `You can still deposit ${naira(left)}.` : "You have reached it."}`;
    }
  }
  return null;
}

/**
 * What bets and games cost the member since `since` (stakes less what they paid back; open bets count as at risk), over every
 * product. Negative means they are up. Used by the weekly loss limit and the reality check.
 */
export async function lossSince(userId: string, mode: string, since: string): Promise<number> {
  const r = await sql<{ n: number }>(
      `SELECT (
         (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("bets")} WHERE user_id = $1 AND COALESCE(wallet, 'demo') = $2 AND free_bet_id IS NULL AND group_id IS NULL AND created_at > $3)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(amount), 0) FROM ${tableName("group_shares")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("virtual_bets")} WHERE user_id = $1 AND wallet = $2 AND created_at > $3)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("crash_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("jet_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("danfo_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - payout), 0) FROM ${tableName("game_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("mines_games")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("card_games")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("lotto_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("bb_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("vr_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("cup_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("keno_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("wheel_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("tn_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("l90_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("bx_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("ay_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("sp_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(fee - COALESCE(payout, 0)), 0) FROM ${tableName("fantasy_entries")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       + (CASE WHEN $2 = 'real' THEN (SELECT COALESCE(SUM(stake - COALESCE(payout, 0)), 0) FROM ${tableName("iv_bets")} WHERE user_id = $1 AND created_at > $3) ELSE 0 END)
       )::bigint AS n`,
    [userId, mode, since],
  );
  return Number(r.rows[0]?.n ?? 0);
}

/** Reality check: how often (minutes) a reminder of time played and today's result pops up. 0 = off. */
export const REALITY_MINUTES = [0, 15, 30, 60] as const;
export async function realityMinutes(userId: string): Promise<number> {
  const row = (await get<{ reality_min?: number | null }>("rg_limits", userId).catch(() => null)) as { reality_min?: number | null } | null;
  // On by default every 60 minutes, as regulators expect; members can make it more frequent or turn it off.
  return row?.reality_min ?? 60;
}
export async function setRealityMinutes(userId: string, minutes: number): Promise<boolean> {
  if (!(REALITY_MINUTES as readonly number[]).includes(minutes)) return false;
  await load(userId);
  await update("rg_limits", userId, { reality_min: minutes, updated_at: nowIso() });
  return true;
}
