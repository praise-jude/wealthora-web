/**
 * USSD betting through Africa's Talking: a member dials the short code from any phone, and the gateway posts each step here.
 * The reply starts "CON " (show a menu and wait for input) or "END " (finish). The phone number must belong to an account, and
 * anything that touches money needs the member's 4-digit USSD PIN (stored as a hash). Five wrong PINs lock USSD for the day.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, first, get, getMany, list, newId, nowIso, Q, tableName, update } from "./appwrite.ts";
import { betBalance, BOOKING_RE, placeBet, takingBets, type AuditFn, type BetMode, type FixtureRow, type SelectionRow } from "./betting.ts";
import { hashPassword, verifyPassword } from "./password.ts";
import { sql } from "./sql.ts";
import { combinedOdds, rawPayout, type BetLimits } from "../lib/betting.ts";
import { normalizePhone } from "../lib/phone.ts";

export type UssdConfig = { mode: BetMode; limits: BetLimits; siteName: string; audit?: (userId: string) => AuditFn };
type User = { name: string; phone: string | null; disabled: boolean | null; ussd_pin: string | null };

const naira = (kobo: number) => `N${(kobo / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const MENU = (site: string) => `CON Welcome to ${site}\n1. My balance\n2. Bet with booking code\n3. My open bets\n4. How to deposit`;

export const pinOk = (pin: string) => /^\d{4}$/.test(pin) && !["0000", "1234", "1111", "4321"].includes(pin);

/** Set or change a member's USSD PIN. */
export async function setUssdPin(userId: string, pin: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!pinOk(pin)) return { ok: false, error: "Choose 4 digits that aren't easy to guess (not 0000, 1234, 1111 or 4321)." };
  await update("users", userId, { ussd_pin: hashPassword(pin) });
  return { ok: true };
}

async function tooManyTries(phone: string): Promise<boolean> {
  const r = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("login_attempts")} WHERE email = $1 AND success = false AND created_at > $2`, [`ussd:${phone}`, new Date(Date.now() - 86_400_000).toISOString()]);
  return Number(r.rows[0]?.n ?? 0) >= 5;
}
/** Check a member's betting PIN (shared by USSD and WhatsApp). Returns what is wrong, or null. Five wrong PINs lock it for the day. */
export async function verifyPin(user: { ussd_pin: string | null }, phone: string, pin: string): Promise<string | null> {
  if (!user.ussd_pin) return "Set a betting PIN first: sign in on the website, open Settings and choose a 4-digit PIN.";
  if (await tooManyTries(phone)) return "Too many wrong PINs. Betting by phone is locked for today. Use the website or app instead.";
  if (!verifyPassword(pin, user.ussd_pin)) {
    await create("login_attempts", newId(), { email: `ussd:${phone}`, ip: null, success: false, created_at: nowIso() });
    return "Wrong PIN.";
  }
  return null;
}
async function checkPin(user: { $id: string } & User, phone: string, pin: string): Promise<string | null> {
  if (!user.ussd_pin) return "END Set a USSD PIN first: sign in on the website, open Settings and choose a 4-digit PIN.";
  if (await tooManyTries(phone)) return "END Too many wrong PINs. USSD is locked for today. Use the website or app instead.";
  if (!verifyPassword(pin, user.ussd_pin)) {
    await create("login_attempts", newId(), { email: `ussd:${phone}`, ip: null, success: false, created_at: nowIso() });
    return "END Wrong PIN.";
  }
  return null;
}

/** The open picks of a booking code with their current odds (closed ones left out). */
export async function bookingPicks(code: string): Promise<{ selectionId: string; odds: number }[]> {
  const row = await get<{ picks: string }>("bookings", code);
  if (!row) return [];
  const ids = (JSON.parse(row.picks) as unknown[]).filter((x): x is string => typeof x === "string");
  const sels = await getMany<SelectionRow>("selections", ids);
  const fixtures = await getMany<FixtureRow>("fixtures", [...sels.values()].map((s) => s.fixture_id));
  return ids.flatMap((id) => {
    const s = sels.get(id);
    const f = s ? fixtures.get(s.fixture_id) : undefined;
    return s && f && s.status === "open" && takingBets(f) ? [{ selectionId: id, odds: s.odds }] : [];
  });
}

/** One USSD step. `text` is everything the member has typed this session, joined with "*". */
export async function handleUssd(phoneNumber: string, text: string, cfg: UssdConfig): Promise<string> {
  const phone = normalizePhone(phoneNumber);
  const user = phone ? await first<User>("users", [Q.equal("phone", phone)]) : null;
  if (!phone || !user) return `END This number isn't linked to a ${cfg.siteName} account. Add your phone number under Profile on the website.`;
  if (user.disabled) return "END This account is suspended. Contact support.";
  const parts = text === "" ? [] : text.split("*");
  const [choice, a, b, c] = parts;

  if (!choice) return MENU(cfg.siteName);
  if (choice === "4") return "END To deposit, sign in on the website or app and open Wallet > Deposit (bank transfer or crypto), or pay cash to a Wealthora Bet agent near you.";

  if (choice === "1") {
    if (a === undefined) return "CON Enter your 4-digit USSD PIN";
    const bad = await checkPin(user, phone, a);
    if (bad) return bad;
    const bal = await betBalance(user.$id, cfg.mode);
    return `END ${cfg.mode === "real" ? "Wallet" : "Demo"} balance: ${naira(bal)}`;
  }

  if (choice === "3") {
    if (a === undefined) return "CON Enter your 4-digit USSD PIN";
    const bad = await checkPin(user, phone, a);
    if (bad) return bad;
    const { rows } = await list<{ ref: string; stake: number; potential: number; legs: number }>("bets", [Q.equal("user_id", user.$id), Q.equal("status", "open"), Q.desc("created_at"), Q.limit(3)]);
    if (!rows.length) return "END You have no open bets.";
    return `END Open bets:\n${rows.map((r) => `${r.ref}: ${r.legs} pick${r.legs > 1 ? "s" : ""}, stake ${naira(r.stake)}, pays ${naira(r.potential)}`).join("\n")}`;
  }

  if (choice === "2") {
    if (a === undefined) return "CON Enter the 6-character booking code";
    const code = a.trim().toUpperCase();
    if (!BOOKING_RE.test(code)) return "END That booking code isn't valid.";
    const picks = await bookingPicks(code);
    if (!picks.length) return "END Betting has closed on every pick in that code.";
    const odds = picks.map((p) => p.odds);
    if (b === undefined) return `CON ${picks.length} pick${picks.length > 1 ? "s" : ""}, total odds ${(combinedOdds(odds) / 100).toFixed(2)}.\nEnter your stake in naira (${naira(cfg.limits.minStake)} to ${naira(cfg.limits.maxStake)})`;
    if (!/^\d{1,7}$/.test(b)) return "END Enter the stake as a whole number, e.g. 500.";
    const stake = Number(b) * 100;
    if (c === undefined) return `CON Stake ${naira(stake)}, pays ${naira(rawPayout(stake, odds))} if it wins.\nEnter your PIN to confirm`;
    const bad = await checkPin(user, phone, c);
    if (bad) return bad;
    const r = await placeBet(user.$id, picks, stake, cfg.audit?.(user.$id), cfg.mode, { limits: cfg.limits, inPlayDelayMs: 0 });
    if (!r.ok) return `END ${r.oddsChanged ? "The odds changed. Dial again to see the new odds." : r.error}`;
    return `END Bet placed: ${r.ref}. Pays ${naira(r.potential)} if it wins. Good luck!`;
  }
  return "END Choose 1, 2, 3 or 4. Dial again to start over.";
}
