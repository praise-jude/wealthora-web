/**
 * Betting by chat message (WhatsApp): a member texts the site's WhatsApp number from the phone number on their account.
 *   BET K7M2QX 500   → the picks of booking code K7M2QX with a ₦500 stake; we reply with the odds and payout and ask for the PIN
 *   1234 (their PIN) → confirms the waiting bet (within 5 minutes)
 *   BAL 1234         → wallet balance
 *   BETS 1234        → open bets
 *   HELP             → how it works
 * The betting PIN is the same as for USSD (Settings on the website). A waiting bet is kept per phone number in chat_sessions.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { first, get, list, nowIso, op, Q, transact } from "./appwrite.ts";
import { betBalance, BOOKING_RE, placeBet, type AuditFn } from "./betting.ts";
import { bookingPicks, verifyPin } from "./ussd.ts";
import { combinedOdds, rawPayout, type BetLimits } from "../lib/betting.ts";
import { normalizePhone } from "../lib/phone.ts";

type User = { name: string; phone: string | null; disabled: boolean | null; ussd_pin: string | null };
type Pending = { code: string; stake: number; at: number };
export type ChatConfig = { real: boolean; limits: BetLimits; siteName: string; siteUrl: string; audit?: (userId: string) => AuditFn };

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const WAIT_MS = 5 * 60_000;

const help = (c: ChatConfig) =>
  [
    `*${c.siteName} on WhatsApp*`,
    "• *BET code stake*: bet on a booking code, e.g. BET K7M2QX 500",
    "• Then reply with your 4-digit betting PIN to confirm",
    "• *BAL pin*: your wallet balance",
    "• *BETS pin*: your open bets",
    `Build a slip and get its booking code on ${c.siteUrl.replace(/^https?:\/\//, "")}. Set your betting PIN under Settings. 18+ only. Bet responsibly.`,
  ].join("\n");

async function setPending(phone: string, p: Pending | null) {
  const row = await get("chat_sessions", phone);
  const data = { state: p ? JSON.stringify(p) : "", updated_at: nowIso() };
  await transact([row ? op.update("chat_sessions", phone, data) : op.create("chat_sessions", phone, data)]);
}
async function getPending(phone: string): Promise<Pending | null> {
  const row = await get<{ state: string }>("chat_sessions", phone);
  if (!row?.state) return null;
  try {
    const p = JSON.parse(row.state) as Pending;
    return Date.now() - p.at < WAIT_MS ? p : null;
  } catch {
    return null;
  }
}

/** One incoming message → the reply text. */
export async function handleChat(fromPhone: string, text: string, cfg: ChatConfig): Promise<string> {
  const phone = normalizePhone(fromPhone.startsWith("+") ? fromPhone : `+${fromPhone}`) ?? normalizePhone(fromPhone);
  const user = phone ? await first<User>("users", [Q.equal("phone", phone)]) : null;
  if (!phone || !user) return `This WhatsApp number isn't linked to a ${cfg.siteName} account. Add it under Profile on ${cfg.siteUrl.replace(/^https?:\/\//, "")}, then message us again.`;
  if (user.disabled) return "This account is suspended. Please contact support.";
  if (!cfg.real) return "Betting by WhatsApp isn't available right now.";
  const words = text.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const [cmd, a, b] = words;

  // A 4-digit reply confirms the bet waiting for this number.
  if (cmd && /^\d{4}$/.test(cmd) && words.length === 1) {
    const p = await getPending(phone);
    if (!p) return "There's no bet waiting to be confirmed. Send BET code stake, e.g. BET K7M2QX 500.";
    const bad = await verifyPin(user, phone, cmd);
    if (bad) return bad;
    await setPending(phone, null);
    const picks = await bookingPicks(p.code);
    if (!picks.length) return "Betting has closed on every pick in that code.";
    const r = await placeBet(user.$id, picks, p.stake, cfg.audit?.(user.$id), "real", { limits: cfg.limits, inPlayDelayMs: 0 });
    if (!r.ok) return r.oddsChanged ? "The odds changed. Send the BET message again to see the new odds." : r.error;
    return `✅ Bet placed: *${r.ref}*\nPays ${naira(r.potential)} if it wins. Good luck!`;
  }

  if (cmd === "BET") {
    const code = (a ?? "").trim();
    if (!BOOKING_RE.test(code)) return "Send BET, the 6-character booking code and your stake, e.g. BET K7M2QX 500.";
    if (!b || !/^\d{1,7}$/.test(b)) return `Add your stake in naira, e.g. BET ${code} 500.`;
    const stake = Number(b) * 100;
    if (stake < cfg.limits.minStake || stake > cfg.limits.maxStake) return `Stake ${naira(cfg.limits.minStake)} to ${naira(cfg.limits.maxStake)}.`;
    const picks = await bookingPicks(code);
    if (!picks.length) return "That booking code wasn't found, or betting has closed on all its picks.";
    const odds = picks.map((x) => x.odds);
    await setPending(phone, { code, stake, at: Date.now() });
    return `${picks.length} pick${picks.length > 1 ? "s" : ""}, total odds *${(combinedOdds(odds) / 100).toFixed(2)}*\nStake ${naira(stake)} → pays *${naira(rawPayout(stake, odds))}* if it wins.\n\nReply with your 4-digit betting PIN within 5 minutes to confirm.`;
  }

  if (cmd === "BAL" || cmd === "BALANCE") {
    if (!a || !/^\d{4}$/.test(a)) return "Send BAL and your betting PIN, e.g. BAL 4821.";
    const bad = await verifyPin(user, phone, a);
    if (bad) return bad;
    return `Wallet balance: *${naira(await betBalance(user.$id, "real"))}*`;
  }

  if (cmd === "BETS") {
    if (!a || !/^\d{4}$/.test(a)) return "Send BETS and your betting PIN, e.g. BETS 4821.";
    const bad = await verifyPin(user, phone, a);
    if (bad) return bad;
    const { rows } = await list<{ ref: string; stake: number; potential: number; legs: number }>("bets", [Q.equal("user_id", user.$id), Q.equal("status", "open"), Q.desc("created_at"), Q.limit(5)]);
    if (!rows.length) return "You have no open bets.";
    return `Open bets:\n${rows.map((r) => `• ${r.ref}: ${r.legs} pick${r.legs > 1 ? "s" : ""}, stake ${naira(r.stake)}, pays ${naira(r.potential)}`).join("\n")}`;
  }

  return `Hi ${user.name.split(" ")[0]}! 👋\n${help(cfg)}`;
}
