/**
 * Win & Save and win targets: two ways for members to keep what they win.
 *  - Win & Save: a share of every win (sports, virtuals, games) moves into a locked savings pot ("savings" wallet in the ledger)
 *    that can't be bet with. It unlocks on a date the member picks; then they move it back to their wallet and withdraw it.
 *  - Win target: when the wallet reaches a target, a withdrawal of a set amount to the member's saved bank account is requested
 *    automatically (it still goes through the normal withdrawal review).
 * The sweep runs whenever the member opens a page, before a withdrawal, and daily for everyone. Fixed ids keep it from moving the
 * same win twice.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { randomBytes } from "node:crypto";
import { first, get, newId, nowIso, op, Q, tableName, transact, withLock } from "./appwrite.ts";
import { realBalance } from "./betting.ts";
import { sql } from "./sql.ts";
import { turnoverBlock } from "./turnover.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
/** Ledger kinds that are winnings (money a bet or game paid back). */
export const WIN_KINDS = ["bet_win", "bet_cashout", "vbet_win", "game_win", "crash_win", "jackpot_win", "tournament_prize"];
export const MAX_SAVE_PCT = 50;

type Plan = {
  pct: number; locked_until: string | null; swept_at: string; target: number | null; wd_amount: number | null; wd_dest: string | null; wd_label: string | null; updated_at: string;
};
export type SavePlan = { pct: number; lockedUntil: string | null; target: number | null; wdAmount: number | null; wdLabel: string | null; saved: number; unlocked: boolean };
export type WdRules = { minWithdrawal: number; threshold: number; turnoverPct: number };

export async function savingsBalance(userId: string): Promise<number> {
  const r = await sql<{ n: number }>(`SELECT COALESCE(SUM(amount), 0)::bigint AS n FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND wallet = 'savings' AND status = 'completed'`, [userId]);
  return Number(r.rows[0]?.n ?? 0);
}

export async function getPlan(userId: string): Promise<SavePlan> {
  const [p, saved] = await Promise.all([get<Plan>("save_plans", userId), savingsBalance(userId)]);
  return {
    pct: p?.pct ?? 0, lockedUntil: p?.locked_until ?? null, target: p?.target ?? null, wdAmount: p?.wd_amount ?? null, wdLabel: p?.wd_label ?? null, saved,
    unlocked: !p?.locked_until || new Date(p.locked_until).getTime() <= Date.now(),
  };
}

/** Set the Win & Save share and lock date. The lock can be moved later but never earlier while money is locked. */
export async function setSavePlan(userId: string, pct: number, lockedUntil: string | null): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!Number.isInteger(pct) || pct < 0 || pct > MAX_SAVE_PCT) return { ok: false, error: `Choose a share from 0% to ${MAX_SAVE_PCT}%.` };
  const until = lockedUntil ? new Date(`${lockedUntil}T00:00:00+01:00`) : null;
  if (lockedUntil && (!until || Number.isNaN(until.getTime()))) return { ok: false, error: "Choose a valid unlock date." };
  if (until && until.getTime() > Date.now() + 2 * 365 * 86_400_000) return { ok: false, error: "Choose an unlock date within two years." };
  const old = await get<Plan>("save_plans", userId);
  const saved = await savingsBalance(userId);
  if (old?.locked_until && saved > 0 && new Date(old.locked_until).getTime() > Date.now() && (!until || until.getTime() < new Date(old.locked_until).getTime())) {
    return { ok: false, error: `Your savings are locked until ${new Date(old.locked_until).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}. You can move the date later, not earlier.` };
  }
  const at = nowIso();
  const data = { pct, locked_until: until ? until.toISOString() : null, updated_at: at };
  await transact([old ? op.update("save_plans", userId, data) : op.create("save_plans", userId, { ...data, swept_at: at, target: null, wd_amount: null, wd_dest: null, wd_label: null })]);
  return { ok: true };
}

/** Set (or with target 0, clear) the win target and the bank account it pays to. */
export async function setWinTarget(userId: string, target: number, amount: number, bank: { bankName: string; account: string; accountName: string } | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const old = await get<Plan>("save_plans", userId);
  const at = nowIso();
  if (!target) {
    if (old) await transact([op.update("save_plans", userId, { target: null, wd_amount: null, wd_dest: null, wd_label: null, updated_at: at })]);
    return { ok: true };
  }
  if (!bank) return { ok: false, error: "Enter the bank account to pay to." };
  if (!Number.isInteger(target) || target < 1_000 * 100) return { ok: false, error: "Set a target of at least ₦1,000." };
  if (!Number.isInteger(amount) || amount <= 0 || amount > target) return { ok: false, error: "The amount to withdraw must be more than 0 and no more than the target." };
  if (bank.bankName.length < 2 || bank.bankName.length > 100 || !/^\d{10}$/.test(bank.account) || bank.accountName.length < 2 || bank.accountName.length > 150) {
    return { ok: false, error: "Enter the bank name, the 10-digit account number and the account name exactly as the bank shows it." };
  }
  const data = { target, wd_amount: amount, wd_dest: `${bank.bankName} · ${bank.account} · ${bank.accountName}`, wd_label: `Bank · ****${bank.account.slice(-4)}`, updated_at: at };
  await transact([old ? op.update("save_plans", userId, data) : op.create("save_plans", userId, { ...data, pct: 0, locked_until: null, swept_at: at })]);
  return { ok: true };
}

/** Move unlocked savings back to the wallet. */
export async function releaseSavings(userId: string, amount: number): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  return withLock(`funding:${userId}`, async () => {
    const plan = await getPlan(userId);
    if (!plan.unlocked) return { ok: false as const, error: `Your savings unlock on ${new Date(plan.lockedUntil!).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` };
    if (!Number.isInteger(amount) || amount <= 0 || amount > plan.saved) return { ok: false as const, error: `You can move up to ${naira(plan.saved)}.` };
    const id = newId(), at = nowIso();
    await transact([
      op.create("ledger_entries", `so${id}`, { user_id: userId, wallet: "savings", amount: -amount, kind: "save_out", status: "completed", ref: `SVO-${id.slice(0, 10).toUpperCase()}`, description: "Moved to your wallet", provider: null, created_at: at }),
      op.create("ledger_entries", `sw${id}`, { user_id: userId, wallet: "funding", amount, kind: "save_out", status: "completed", ref: `SVO-${id.slice(0, 10).toUpperCase()}-W`, description: "From your Win & Save pot", provider: null, created_at: at }),
    ]);
    return { ok: true as const, message: `${naira(amount)} moved to your wallet.` };
  });
}

/**
 * Move the member's share of new winnings into savings, then check the win target. Cheap when the member has no plan (one lookup).
 * Returns what was saved (kobo).
 */
export async function sweepSavings(userId: string, rules?: WdRules): Promise<number> {
  const plan = await get<Plan>("save_plans", userId);
  if (!plan) return 0;
  let saved = 0;
  if (plan.pct > 0) {
    saved = await withLock(`funding:${userId}`, async () => {
      const fresh = await get<Plan>("save_plans", userId);
      if (!fresh || fresh.pct <= 0) return 0;
      const r = await sql<{ n: number; last: string | null }>(
        `SELECT COALESCE(SUM(amount), 0)::bigint AS n, MAX(created_at) AS last FROM ${tableName("ledger_entries")}
          WHERE user_id = $1 AND wallet = 'funding' AND status = 'completed' AND kind = ANY($2) AND created_at > $3`,
        [userId, WIN_KINDS, fresh.swept_at],
      );
      const won = Number(r.rows[0]?.n ?? 0);
      const last = r.rows[0]?.last ? new Date(r.rows[0].last).toISOString() : null;
      if (!last || won <= 0) return 0;
      // Only what is still in the wallet can be put aside (the member may already have bet it).
      const amount = Math.min(Math.floor((won * fresh.pct) / 100), await realBalance(userId));
      const id = newId(), at = nowIso();
      await transact([
        op.update("save_plans", userId, { swept_at: last }),
        ...(amount > 0
          ? [
              op.create("ledger_entries", `si${id}`, { user_id: userId, wallet: "funding", amount: -amount, kind: "save_in", status: "completed", ref: `SVI-${id.slice(0, 10).toUpperCase()}`, description: `Win & Save · ${fresh.pct}% of your winnings`, provider: null, created_at: at }),
              op.create("ledger_entries", `sv${id}`, { user_id: userId, wallet: "savings", amount, kind: "save_in", status: "completed", ref: `SVI-${id.slice(0, 10).toUpperCase()}-S`, description: `${fresh.pct}% of your winnings`, provider: null, created_at: at }),
            ]
          : []),
      ]);
      return Math.max(0, amount);
    });
  }
  if (plan.target && plan.wd_amount && plan.wd_dest && rules) await checkTarget(userId, rules).catch((e) => console.error("[savings] win target failed", e));
  return saved;
}

/** Request the win-target withdrawal when the wallet has reached the target (one at a time). */
async function checkTarget(userId: string, rules: WdRules): Promise<boolean> {
  return withLock(`funding:${userId}`, async () => {
    const plan = await get<Plan>("save_plans", userId);
    if (!plan?.target || !plan.wd_amount || !plan.wd_dest) return false;
    const balance = await realBalance(userId);
    if (balance < plan.target || plan.wd_amount < rules.minWithdrawal * 100) return false;
    const waiting = await first("withdrawals", [Q.equal("user_id", userId), Q.equal("status", ["pending_review", "approved", "processing", "awaiting_second_approval"])]);
    if (waiting) return false;
    const kyc = await first<{ status: string }>("kyc_submissions", [Q.equal("user_id", userId), Q.desc("created_at")]);
    if (kyc?.status !== "verified") return false;
    if (await turnoverBlock(userId, rules.turnoverPct)) return false;
    const code = randomBytes(3).toString("hex").toUpperCase();
    const ref = `WDR-${code}`, at = nowIso();
    await transact([
      op.create("ledger_entries", newId(), { user_id: userId, wallet: "funding", amount: -plan.wd_amount, kind: "withdrawal_hold", status: "completed", ref: `WHL-${code}`, description: `Withdrawal hold · ${ref} (win target)`, provider: null, created_at: at }),
      op.create("withdrawals", newId(), { ref, user_id: userId, amount: plan.wd_amount, method: plan.wd_label ?? "Bank", destination: plan.wd_dest, risk: plan.wd_amount > rules.threshold * 100 ? "Medium" : "Low", status: "pending_review", created_at: at }),
      op.create("notifications", newId(), { user_id: userId, title: "Win target reached!", body: `Your wallet reached ${naira(plan.target)}, so we requested a ${naira(plan.wd_amount)} withdrawal (${ref}) to ${plan.wd_label}, as you asked.`, read_at: null, created_at: at }),
    ]);
    return true;
  });
}

/** Daily: sweep every member with a plan. */
export async function sweepAllSavings(rules: WdRules): Promise<number> {
  const r = await sql<{ id: string }>(`SELECT id FROM ${tableName("save_plans")} WHERE pct > 0 OR target IS NOT NULL LIMIT 2000`);
  for (const { id } of r.rows) await sweepSavings(id, rules).catch(() => 0);
  return r.rows.length;
}
