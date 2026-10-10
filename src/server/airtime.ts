/**
 * Airtime rewards: airtime the house gives members (paid from the VTpass wallet, never from a member's wallet).
 *  - Referrals: every `every` friends a member refers who pass ID verification earn `amount` of airtime (settings; 0 = off).
 *  - Admin gifts: contest winners, sponsor prizes (Admin → Rewards).
 *  - Wealth Coins: the shop's airtime item.
 * A reward waits as "available" until the member claims it, choosing the network and phone number, so the right network is always
 * used. Claiming sends it at once; if VTpass fails it goes back to "available" to try again; a lost answer ("sending") is settled by
 * sweepAirtime(). Every reward has a fixed id, so it can only be given and sent once. A daily cap limits what can go out in 24 hours.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { first, get, isConflict, list, listAll, newId, nowIso, op, Q, tableName, transact, update, withLock } from "./appwrite.ts";
import { airtimeStatus, billsEnabled, sendHouseAirtime, SERVICES } from "./bills.ts";
import { sql } from "./sql.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
type RewardRow = {
  user_id: string; amount: number; reason: string; status: string; network: string | null; phone: string | null; request_id: string | null; note: string | null;
  created_at: string; claimed_at: string | null;
};
export type AirtimeReward = { id: string; amount: number; reason: string; status: string; network: string | null; phone: string | null; note: string | null; createdAt: string };
export const AIRTIME_NETWORKS = SERVICES.airtime;

/** Give a reward (fixed id = given once). Returns false if that id was already used. */
export async function grantAirtime(id: string, userId: string, amount: number, reason: string): Promise<boolean> {
  if (!Number.isInteger(amount) || amount < 5_000 || amount > 5_000_000) return false;
  try {
    const at = nowIso();
    await transact([
      op.create("airtime_rewards", id.slice(0, 80), { user_id: userId, amount, reason: reason.slice(0, 120), status: "available", network: null, phone: null, request_id: null, note: null, created_at: at, claimed_at: null }),
      op.create("notifications", newId(), { user_id: userId, title: `You've won ${naira(amount)} airtime!`, body: `${reason}. Claim it under Rewards: pick your network and number and it arrives in seconds.`.slice(0, 500), read_at: null, created_at: at }),
    ]);
    return true;
  } catch (e) {
    if (isConflict(e)) return false;
    throw e;
  }
}

/** Admin: give a member airtime by email. */
export async function grantAirtimeByEmail(email: string, amount: number, reason: string, adminId: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const u = await first<{ email: string; name: string }>("users", [Q.equal("email", email.trim().toLowerCase())]);
  if (!u) return { ok: false, error: "No member has that email." };
  if (!(await grantAirtime(`arA${newId()}`, u.$id, amount, reason || "A gift from Wealthora"))) return { ok: false, error: "Amount must be ₦50 to ₦50,000." };
  return { ok: true, message: `${naira(amount)} airtime given to ${u.name}. They claim it under Rewards.${adminId ? "" : ""}` };
}

export async function myAirtime(userId: string): Promise<AirtimeReward[]> {
  const { rows } = await list<RewardRow>("airtime_rewards", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(20)]);
  return rows.map((r) => ({ id: r.$id, amount: r.amount, reason: r.reason, status: r.status, network: r.network, phone: r.phone, note: r.note, createdAt: r.created_at }));
}

export type ClaimResult = { ok: true; message: string } | { ok: false; error: string };

export async function claimAirtime(userId: string, id: string, network: string, phone: string, dailyCap: number): Promise<ClaimResult> {
  if (!billsEnabled()) return { ok: false, error: "Airtime rewards open soon. Your reward is safe: claim it later." };
  if (!AIRTIME_NETWORKS.some((n) => n.id === network)) return { ok: false, error: "Pick your network." };
  const tel = phone.replace(/\s+/g, "");
  if (!/^0[789][01]\d{8}$/.test(tel)) return { ok: false, error: "Enter an 11-digit Nigerian number, e.g. 08031234567." };
  return withLock(`airtime:${id}`, async (): Promise<ClaimResult> => {
    const r = await get<RewardRow>("airtime_rewards", id);
    if (!r || r.user_id !== userId) return { ok: false, error: "That reward wasn't found." };
    if (r.status !== "available") return { ok: false, error: r.status === "sent" ? "This reward was already sent." : "This reward is being sent. Check back in a few minutes." };
    if (dailyCap > 0) {
      const day = await sql<{ n: number }>(`SELECT COALESCE(SUM(amount), 0)::bigint AS n FROM ${tableName("airtime_rewards")} WHERE status IN ('sent', 'sending') AND claimed_at > $1`, [new Date(Date.now() - 86_400_000).toISOString()]);
      if (Number(day.rows[0]!.n) + r.amount > dailyCap) return { ok: false, error: "Today's airtime rewards have all gone out. Please claim again tomorrow; your reward is safe." };
    }
    await update("airtime_rewards", id, { status: "sending", network, phone: tel, claimed_at: nowIso(), note: null });
    const s = await sendHouseAirtime(network, tel, r.amount);
    if (s.state === "delivered") {
      await update("airtime_rewards", id, { status: "sent", request_id: s.requestId, note: null });
      return { ok: true, message: `${naira(r.amount)} airtime sent to ${tel}. Enjoy!` };
    }
    if (s.state === "failed") {
      await update("airtime_rewards", id, { status: "available", request_id: null, note: (s.note || "The network didn't accept it").slice(0, 200) });
      return { ok: false, error: `It didn't go through (${s.note || "network error"}). Check the network and number and try again.` };
    }
    await update("airtime_rewards", id, { request_id: s.requestId });
    return { ok: true, message: "It's on its way. If it hasn't arrived in a few minutes, check back here." };
  });
}

/** Settle claims whose answer was lost, and give referral airtime that is due. Returns how many changed. */
export async function sweepAirtime(cfg: { referralAirtime: number; referralAirtimeEvery: number }, now = Date.now()): Promise<number> {
  let n = 0;
  if (billsEnabled()) {
    const waiting = await listAll<RewardRow>("airtime_rewards", [Q.equal("status", "sending"), Q.lt("claimed_at", new Date(now - 120_000).toISOString()), Q.limit(100)]);
    for (const r of waiting) {
      if (!r.request_id) {
        // Never reached VTpass (the server stopped mid-claim): let the member claim again.
        await update("airtime_rewards", r.$id, { status: "available" });
        n++;
        continue;
      }
      const st = await airtimeStatus(r.request_id);
      if (st === "delivered") await update("airtime_rewards", r.$id, { status: "sent" });
      else if (st === "failed") await update("airtime_rewards", r.$id, { status: "available", request_id: null, note: "Didn't go through: try again" });
      else continue;
      n++;
    }
  }
  // Referral milestones: one reward for each full `every` verified friends (ids per milestone, so each is given once).
  const amount = Math.round(cfg.referralAirtime * 100), every = Math.max(1, Math.round(cfg.referralAirtimeEvery));
  if (amount > 0) {
    const counts = await sql<{ referrer: string; n: number }>(
      `SELECT u.referred_by AS referrer, COUNT(DISTINCT u.id)::int AS n FROM ${tableName("users")} u
         JOIN ${tableName("kyc_submissions")} k ON k.user_id = u.id AND k.status = 'verified'
        WHERE u.referred_by IS NOT NULL AND u.referred_by <> u.id GROUP BY u.referred_by HAVING COUNT(DISTINCT u.id) >= $1`,
      [every],
    );
    for (const c of counts.rows) {
      for (let k = 1; k <= Math.floor(Number(c.n) / every) && k <= 50; k++) {
        const id = `arR${c.referrer}m${k}`;
        if (await get("airtime_rewards", id.slice(0, 80))) continue;
        if (await grantAirtime(id, c.referrer, amount, `${k * every} friends you invited are verified`)) n++;
      }
    }
  }
  return n;
}
