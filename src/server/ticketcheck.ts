/**
 * Ticket checker: anyone holding a bet code (from a printed receipt or the QR code on it) can see where the bet stands, and
 * anyone can look up the picks behind a booking code. No names or account details are ever shown: only the picks, odds,
 * stake, result and payout. Lookups are rate-limited per address so codes can't be guessed in bulk.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { first, get, getMany, listAll, nowIso, Q, tableName, create, newId } from "./appwrite.ts";
import { BOOKING_RE, takingBets, type BetRow, type FixtureRow, type LegRow, type SelectionRow } from "./betting.ts";
import { sql } from "./sql.ts";
import { pickLabel } from "../lib/betting.ts";

export const BET_REF_RE = /^BET-[A-F0-9]{8}$/;

export type TicketView = {
  kind: "ticket";
  ref: string;
  placedAt: string;
  status: string;
  stake: number;
  odds: number;
  potential: number;
  payout: number | null;
  freeBet: boolean;
  builder: boolean;
  cashTicket: { paidOut: string | null } | null;
  legs: { label: string; odds: number; status: string; kickoff: string | null; score: string | null }[];
};
export type BookingView = { kind: "booking"; code: string; picks: { label: string; odds: number; open: boolean; kickoff: string }[] };
export type CheckResult = TicketView | BookingView | { kind: "error"; error: string };

/** Too many lookups from one address in 10 minutes. */
async function limited(ip: string | null): Promise<boolean> {
  if (!ip) return false;
  const r = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("login_attempts")} WHERE email = $1 AND created_at > $2`, [`check:${ip}`, new Date(Date.now() - 10 * 60_000).toISOString()]);
  return Number(r.rows[0]?.n ?? 0) >= 60;
}

export async function checkCode(raw: string, ip: string | null): Promise<CheckResult> {
  const code = String(raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
  if (await limited(ip)) return { kind: "error", error: "Too many checks from this connection. Please wait a few minutes and try again." };
  await create("login_attempts", newId(), { email: `check:${ip ?? "unknown"}`, ip, success: true, created_at: nowIso() }).catch(() => {});

  if (BET_REF_RE.test(code)) {
    const bet = await first<BetRow & { cash_paid_at?: string | null; builder_odds?: number | null }>("bets", [Q.equal("ref", code)]);
    if (!bet || bet.wallet !== "real") return { kind: "error", error: "No ticket was found with that code. Check the letters and numbers and try again." };
    const legs = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", bet.$id), Q.asc("created_at")]);
    const fixtures = await getMany<FixtureRow & { live_home?: number | null; live_away?: number | null }>("fixtures", legs.map((l) => l.fixture_id));
    return {
      kind: "ticket", ref: bet.ref, placedAt: bet.created_at, status: bet.status, stake: bet.stake, odds: bet.odds, potential: bet.potential, payout: bet.payout,
      freeBet: Boolean(bet.free_bet_id), builder: Boolean(bet.builder_odds),
      cashTicket: !bet.placed_by && bet.cash_paid_at !== undefined && (await isAgent(bet.user_id)) ? { paidOut: bet.cash_paid_at ?? null } : null,
      legs: legs.map((l) => {
        const f = fixtures.get(l.fixture_id);
        const score = f ? (f.status === "settled" && f.home_score != null ? `${f.home_score}–${f.away_score}` : f.live_home != null ? `${f.live_home}–${f.live_away} (live)` : null) : null;
        return { label: l.label, odds: l.odds, status: l.status, kickoff: f?.starts_at ?? null, score };
      }),
    };
  }

  if (BOOKING_RE.test(code)) {
    const row = await get<{ picks: string }>("bookings", code);
    if (!row) return { kind: "error", error: "No booking code was found. Booking codes have 6 letters and numbers, like K7M2QX." };
    let ids: string[] = [];
    try {
      const parsed: unknown = JSON.parse(row.picks);
      if (Array.isArray(parsed)) ids = parsed.filter((x): x is string => typeof x === "string").slice(0, 50);
    } catch {
      return { kind: "error", error: "That booking code couldn't be read." };
    }
    const sels = await getMany<SelectionRow>("selections", ids);
    const fixtures = await getMany<FixtureRow>("fixtures", [...sels.values()].map((s) => s.fixture_id));
    return {
      kind: "booking", code,
      picks: ids.flatMap((id) => {
        const s = sels.get(id);
        const f = s ? fixtures.get(s.fixture_id) : undefined;
        return s && f ? [{ label: `${f.home} v ${f.away}: ${pickLabel(s.market, s.outcome, f.home, f.away, f.sport)}`, odds: s.odds, open: s.status === "open" && takingBets(f), kickoff: f.starts_at }] : [];
      }),
    };
  }
  return { kind: "error", error: "Enter a ticket code like BET-575A830A, or a 6-character booking code like K7M2QX." };
}

/** Cash tickets are bets kept under an agent's own account. */
async function isAgent(userId: string): Promise<boolean> {
  const u = await get<{ agent?: boolean | null }>("users", userId);
  return Boolean(u?.agent);
}
