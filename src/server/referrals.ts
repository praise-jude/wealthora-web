import "server-only";
import { formatMoney } from "@/lib/format";
import { first, get, isConflict, listAll, newId, nowIso, op, Q, transact } from "./appwrite";
import { auditOp } from "./audit";
import { getSettings } from "./settings";

const K = 100;

/**
 * Pays the referrer once their friend is verified AND has made a qualifying deposit (at least the online-payment minimum).
 * Safe to call any time and as often as you like: the ledger row id is derived from the friend's id, so the reward can only
 * ever be paid once. Never throws, so it can't break the deposit or KYC step that triggered it.
 */
export async function rewardReferrerIfEligible(userId: string): Promise<void> {
  try {
    const cfg = await getSettings();
    if (cfg.referralReward <= 0) return;
    const user = await get<{ referred_by: string | null; name: string }>("users", userId);
    if (!user?.referred_by) return;
    const referrer = await get<{ disabled: boolean | null }>("users", user.referred_by).catch(() => null);
    if (!referrer || referrer.disabled) return;
    const kyc = await first<{ status: string }>("kyc_submissions", [Q.equal("user_id", userId), Q.desc("created_at")]);
    if (kyc?.status !== "verified") return;
    const deposits = await listAll<{ amount: number }>("ledger_entries", [
      Q.equal("user_id", userId), Q.equal("wallet", "funding"), Q.equal("status", "completed"), Q.equal("kind", ["deposit", "crypto_deposit"]), Q.select(["amount"]),
    ]);
    if (!deposits.some((d) => d.amount >= cfg.cardMin * K)) return;

    const now = nowIso();
    const kobo = cfg.referralReward * K;
    const first1 = user.name.trim().split(/\s+/)[0] ?? "A friend";
    await transact([
      op.create("ledger_entries", `rf${userId}`, {
        user_id: user.referred_by, wallet: "reward", amount: kobo, kind: "referral", status: "completed", ref: `REF-${userId.slice(0, 8).toUpperCase()}`,
        description: `Referral reward · ${first1} joined`, provider: null, created_at: now,
      }),
      op.create("notifications", newId(), {
        user_id: user.referred_by, title: "Referral reward earned", body: `${first1} verified their account and made a deposit. ${formatMoney(cfg.referralReward)} was added to your Reward wallet.`, read_at: null, created_at: now,
      }),
      auditOp({ actor: null, action: `paid referral reward ${formatMoney(cfg.referralReward)} to ${user.referred_by} for ${userId}`, target: userId }, `rf${userId}a`),
    ]);
  } catch (e) {
    if (!isConflict(e)) console.error("[referral] could not evaluate reward", e);
  }
}
