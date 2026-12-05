/**
 * Betting and money patterns worth a human look. These are signals, not proof: a member can simply be good or lucky.
 * Used by Admin → Fraud → Run checks. Real money only.
 *
 * Plain TypeScript with explicit .ts imports so it runs inside Next.js and from Node scripts/tests.
 */
import { tableName } from "./appwrite.ts";
import { sql } from "./sql.ts";
import { STAKE_KINDS } from "./turnover.ts";

export type Signal = { userId: string; kind: "win_rate" | "live_wins" | "low_turnover" | "game_wins"; detail: string };

const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString("en-US")}`;
const DAY = 86_400_000;

export const RULES = {
  /** Won at least this share of at least this many settled bets in 30 days. */
  winRate: { minBets: 20, share: 0.75 },
  /** Same, for bets placed during a match (could mean betting on something already seen on a faster feed). */
  liveWins: { minBets: 5, share: 0.8 },
  /** Asked to withdraw after staking less than this share of what they deposited (deposits of at least minDeposits kobo). */
  lowTurnover: { share: 0.3, minDeposits: 50_000 * 100 },
  /** Games and virtual sports: won at least this much more than staked in 30 days, at least `ratio` times the stakes. */
  gameWins: { minProfit: 500_000 * 100, ratio: 2 },
};

/** Staff accounts (owner and admins) are never scanned: the owner funds and tests the site from their own account (owner's request, 5 Dec 2026). */
export async function staffIds(): Promise<Set<string>> {
  const r = await sql<{ id: string }>(`SELECT id FROM ${tableName("users")} WHERE role IS NOT NULL AND role <> 'user'`, []);
  return new Set(r.rows.map((x) => x.id));
}

export async function bettingSignals(now: number = Date.now()): Promise<Signal[]> {
  const since = new Date(now - 30 * DAY).toISOString();
  const all: Signal[] = [];
  const out = { push: (x: Signal) => all.push(x) };

  const wins = await sql<{ user_id: string; bets: number; wins: number; staked: number; paid: number }>(
    `SELECT user_id, COUNT(*)::bigint AS bets, COUNT(*) FILTER (WHERE status = 'won')::bigint AS wins, COALESCE(SUM(stake), 0)::bigint AS staked, COALESCE(SUM(COALESCE(payout, 0)), 0)::bigint AS paid
     FROM ${tableName("bets")} WHERE wallet = 'real' AND status IN ('won', 'lost') AND settled_at > $1 GROUP BY user_id HAVING COUNT(*) >= $2`,
    [since, RULES.winRate.minBets],
  );
  for (const w of wins.rows) {
    const bets = Number(w.bets);
    const won = Number(w.wins);
    if (won / bets >= RULES.winRate.share) {
      out.push({ userId: w.user_id, kind: "win_rate", detail: `Won ${won} of ${bets} real-money bets in 30 days (${Math.round((won / bets) * 100)}%): staked ${naira(Number(w.staked))}, paid ${naira(Number(w.paid))}` });
    }
  }

  const live = await sql<{ user_id: string; bets: number; wins: number }>(
    `SELECT b.user_id, COUNT(*)::bigint AS bets, COUNT(*) FILTER (WHERE b.status = 'won')::bigint AS wins
     FROM ${tableName("bets")} b WHERE b.wallet = 'real' AND b.status IN ('won', 'lost') AND b.settled_at > $1
       AND EXISTS (SELECT 1 FROM ${tableName("bet_legs")} l WHERE l.bet_id = b.id AND l.live = true)
     GROUP BY b.user_id HAVING COUNT(*) >= $2`,
    [since, RULES.liveWins.minBets],
  );
  for (const w of live.rows) {
    const bets = Number(w.bets);
    const won = Number(w.wins);
    if (won / bets >= RULES.liveWins.share) out.push({ userId: w.user_id, kind: "live_wins", detail: `Won ${won} of ${bets} live (in-play) bets in 30 days. Check the bets were not placed after the event they bet on` });
  }

  const quiet = await sql<{ user_id: string; asked: number; deposits: number; staked: number }>(
    `SELECT w.user_id, SUM(w.amount)::bigint AS asked,
            (SELECT COALESCE(SUM(amount), 0) FROM ${tableName("ledger_entries")} d WHERE d.user_id = w.user_id AND d.wallet = 'funding' AND d.status = 'completed' AND d.kind IN ('deposit', 'crypto_deposit', 'agent_deposit'))::bigint AS deposits,
            (SELECT COALESCE(-SUM(amount), 0) FROM ${tableName("ledger_entries")} s WHERE s.user_id = w.user_id AND s.wallet = 'funding' AND s.status = 'completed' AND s.kind = ANY($2))::bigint AS staked
     FROM ${tableName("withdrawals")} w WHERE w.created_at > $1 AND w.status NOT IN ('rejected', 'returned') GROUP BY w.user_id`,
    [since, STAKE_KINDS],
  );
  for (const q of quiet.rows) {
    const deposits = Number(q.deposits);
    const staked = Number(q.staked);
    if (deposits >= RULES.lowTurnover.minDeposits && staked < deposits * RULES.lowTurnover.share) {
      out.push({ userId: q.user_id, kind: "low_turnover", detail: `Deposited ${naira(deposits)}, staked only ${naira(staked)}, then asked to withdraw ${naira(Number(q.asked))} in 30 days (money passing through with little betting)` });
    }
  }

  // Games and virtual sports: a big net win over 30 days. Usually luck, but worth a look (a bug or a leaked result would look like this).
  const games = await sql<{ user_id: string; staked: number; won: number }>(
    `SELECT user_id, COALESCE(-SUM(amount) FILTER (WHERE kind IN ('game_stake', 'crash_stake', 'vbet_stake')), 0)::bigint AS staked,
            COALESCE(SUM(amount) FILTER (WHERE kind IN ('game_win', 'crash_win', 'vbet_win', 'jackpot_win')), 0)::bigint AS won
     FROM ${tableName("ledger_entries")} WHERE wallet = 'funding' AND status = 'completed' AND created_at > $1 GROUP BY user_id`,
    [since],
  );
  for (const g of games.rows) {
    const staked = Number(g.staked), won = Number(g.won);
    if (won - staked >= RULES.gameWins.minProfit && won >= staked * RULES.gameWins.ratio) {
      out.push({ userId: g.user_id, kind: "game_wins", detail: `Games and virtual sports: won ${naira(won)} from ${naira(staked)} staked in 30 days (${(won / Math.max(1, staked)).toFixed(1)}x). Usually luck; check the plays look normal` });
    }
  }
  const staff = await staffIds();
  return all.filter((x) => !staff.has(x.userId));
}
