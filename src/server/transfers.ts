/**
 * Wallet IDs and transfers between members. Every member has a unique Wallet ID (e.g. WB-7K3M-9QX2) that others can send money to
 * from their own Funding wallet. Guard rails against fraud and money laundering (members; admins are exempt):
 *  - the sender's KYC must be verified, they must not be on a break, and they confirm with their password;
 *  - per-transfer and 24-hour limits (Admin → Settings), 0 switches transfers off;
 *  - only money that has been played through can be sent (the withdrawal turnover rule);
 *  - money received counts like a deposit, so it must be played through once before it can be withdrawn.
 * The debit and the credit are written in one transaction, under the sender's wallet lock.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { randomBytes } from "node:crypto";
import { first, get, isConflict, list, newId, nowIso, op, Q, tableName, transact, update, withLock } from "./appwrite.ts";
import { betBalance } from "./betting.ts";
import { verifyPassword } from "./password.ts";
import { getRg } from "./rg.ts";
import { sql } from "./sql.ts";
import { turnoverBlock } from "./turnover.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const WALLET_ID_RE = /^WB-?[A-HJ-NP-Z2-9]{4}-?[A-HJ-NP-Z2-9]{4}$/;
/** "wb7k3m9qx2" or "WB-7K3M-9QX2" → "WB-7K3M-9QX2". */
export const normalizeWalletId = (raw: string) => {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^WB/, "");
  return c.length === 8 ? `WB-${c.slice(0, 4)}-${c.slice(4)}` : "";
};
/** "Adaeze Okafor" → "Adaeze O." (what the sender sees before confirming). */
export const shortName = (name: string) => {
  const [a, b] = name.trim().split(/\s+/);
  return b ? `${a} ${b[0]!.toUpperCase()}.` : (a ?? "Member");
};

type U = { name: string; email: string; role: string; disabled: boolean | null; wallet_code: string | null; password_hash: string };
export type TransferRules = { max: number; daily: number; turnoverPct: number };
export type TransferResult = { ok: true; message: string; ref: string } | { ok: false; error: string };

/** The member's Wallet ID, made the first time it is needed. */
export async function walletId(userId: string): Promise<string> {
  const u = await get<U>("users", userId);
  if (!u) return "";
  if (u.wallet_code) return u.wallet_code;
  for (let i = 0; i < 6; i++) {
    const c = Array.from(randomBytes(8), (b) => CHARS[b % CHARS.length]).join("");
    const code = `WB-${c.slice(0, 4)}-${c.slice(4)}`;
    try {
      await update("users", userId, { wallet_code: code });
      return code;
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
  }
  throw new Error("Couldn't make a wallet ID");
}

/** Who a Wallet ID belongs to (short name only), for the sender to check before sending. */
export async function lookupWallet(raw: string, senderId: string): Promise<{ ok: true; code: string; name: string } | { ok: false; error: string }> {
  const code = normalizeWalletId(raw);
  if (!code) return { ok: false, error: "Enter a Wallet ID like WB-7K3M-9QX2." };
  const u = await first<U>("users", [Q.equal("wallet_code", code)]);
  if (!u || u.disabled) return { ok: false, error: "No active wallet has that ID. Check it with the person." };
  if (u.$id === senderId) return { ok: false, error: "That's your own Wallet ID." };
  return { ok: true, code, name: shortName(u.name) };
}

const isAdmin = (role: string) => role !== "user";

/** Sent in the last 24 hours (kobo). */
async function sentToday(userId: string): Promise<number> {
  const r = await sql<{ n: number }>(`SELECT COALESCE(-SUM(amount), 0)::bigint AS n FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND kind = 'transfer_out' AND created_at > $2`, [userId, new Date(Date.now() - 86_400_000).toISOString()]);
  return Number(r.rows[0]?.n ?? 0);
}

export async function sendMoney(senderId: string, rawCode: string, amount: number, password: string, note: string, rules: TransferRules): Promise<TransferResult> {
  const sender = await get<U>("users", senderId);
  if (!sender || sender.disabled) return { ok: false, error: "Your account can't send money." };
  const admin = isAdmin(sender.role);
  if (!admin && rules.max <= 0) return { ok: false, error: "Sending money to other members isn't available right now." };
  if (!Number.isInteger(amount) || amount < 100 * 100) return { ok: false, error: "The smallest transfer is ₦100." };
  if (!admin && amount > rules.max) return { ok: false, error: `The most you can send at once is ${naira(rules.max)}.` };
  if (!verifyPassword(password, sender.password_hash)) return { ok: false, error: "That password isn't right." };
  const found = await lookupWallet(rawCode, senderId);
  if (!found.ok) return found;
  const to = (await first<U>("users", [Q.equal("wallet_code", found.code)]))!;
  if (!admin) {
    const kyc = await first<{ status: string }>("kyc_submissions", [Q.equal("user_id", senderId), Q.desc("created_at")]);
    if (kyc?.status !== "verified") return { ok: false, error: "Verify your identity (KYC) before sending money to other members." };
    if ((await getRg(senderId)).excluded) return { ok: false, error: "You're taking a break from betting, so you can't send money right now." };
    const notPlayed = await turnoverBlock(senderId, rules.turnoverPct);
    if (notPlayed) return { ok: false, error: notPlayed.replace("before they can be withdrawn", "before they can be sent or withdrawn") };
  }
  const cleanNote = note.trim().replace(/\s+/g, " ").slice(0, 100);
  return withLock(`funding:${senderId}`, async (): Promise<TransferResult> => {
    if (!admin) {
      const today = await sentToday(senderId);
      if (today + amount > rules.daily) return { ok: false, error: `You can send up to ${naira(rules.daily)} in 24 hours${today ? ` (${naira(Math.max(0, rules.daily - today))} left)` : ""}.` };
    }
    const balance = await betBalance(senderId, "real");
    if (balance < amount) return { ok: false, error: `Your wallet has ${naira(balance)}, which is less than this transfer.` };
    const id = newId();
    const ref = `TRF-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const from = shortName(sender.name), toName = shortName(to.name);
    await transact([
      op.create("ledger_entries", `xo${id}`, { user_id: senderId, wallet: "funding", amount: -amount, kind: "transfer_out", status: "completed", ref, description: `Sent to ${toName} (${found.code})${cleanNote ? ` · ${cleanNote}` : ""}`.slice(0, 290), provider: null, created_at: at }),
      op.create("ledger_entries", `xi${id}`, { user_id: to.$id, wallet: "funding", amount, kind: "transfer_in", status: "completed", ref: `${ref}-R`, description: `From ${from}${cleanNote ? ` · ${cleanNote}` : ""}`.slice(0, 290), provider: null, created_at: at }),
      op.create("notifications", newId(), { user_id: to.$id, title: `You received ${naira(amount)}`, body: `${from} sent ${naira(amount)} to your Wealthora Bet wallet${cleanNote ? `: "${cleanNote}"` : ""}. Ref ${ref}.`, read_at: null, created_at: at }),
    ]);
    return { ok: true, ref, message: `Sent ${naira(amount)} to ${toName}. Reference ${ref}.` };
  });
}

export type TransferRow = { ref: string; amount: number; direction: "in" | "out"; description: string; at: string };
export async function myTransfers(userId: string, limit = 15): Promise<TransferRow[]> {
  const { rows } = await list<{ ref: string; amount: number; kind: string; description: string; created_at: string }>("ledger_entries", [Q.equal("user_id", userId), Q.equal("kind", ["transfer_in", "transfer_out"]), Q.desc("created_at"), Q.limit(limit)]);
  return rows.map((r) => ({ ref: r.ref, amount: Math.abs(r.amount), direction: r.amount > 0 ? "in" : "out", description: r.description, at: r.created_at }));
}
