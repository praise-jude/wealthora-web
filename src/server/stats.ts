import "server-only";
import { tableName } from "@/server/appwrite";
import { sql } from "@/server/sql";

export type StatGroup = { label: string; bets: number; wins: number; staked: number; returned: number };
export type MyStats = {
  total: StatGroup; groups: StatGroup[];
  biggestWin: number; bestOddsWon: number; longestStreak: number; currentStreak: number;
};

/** A member's own betting record for one kind of money: settled sportsbook bets (singles, accumulators) and Virtual Football. */
export async function myStats(userId: string, mode: "real" | "demo"): Promise<MyStats> {
  const [sports, virtual] = await Promise.all([
    sql<{ legs: number; stake: number; payout: number | null; status: string; odds: number; free_bet_id: string | null; settled_at: string }>(
      `SELECT legs, stake, payout, status, odds, free_bet_id, settled_at FROM ${tableName("bets")}
       WHERE user_id = $1 AND COALESCE(wallet, 'demo') = $2 AND status IN ('won', 'lost', 'cashed') ORDER BY settled_at`,
      [userId, mode],
    ),
    sql<{ stake: number; payout: number | null; status: string; odds: number; settled_at: string }>(
      `SELECT stake, payout, status, odds, settled_at FROM ${tableName("virtual_bets")} WHERE user_id = $1 AND wallet = $2 AND status IN ('won', 'lost') ORDER BY settled_at`,
      [userId, mode],
    ),
  ]);
  const empty = (label: string): StatGroup => ({ label, bets: 0, wins: 0, staked: 0, returned: 0 });
  const singles = empty("Singles"), accas = empty("Accumulators"), virt = empty("Virtual Football"), total = empty("All bets");
  let biggestWin = 0, bestOddsWon = 0;
  const all: { won: boolean; at: string }[] = [];
  const add = (g: StatGroup, stake: number, payout: number, won: boolean) => {
    for (const x of [g, total]) {
      x.bets++;
      x.staked += stake;
      x.returned += payout;
      if (won) x.wins++;
    }
  };
  for (const b of sports.rows) {
    const stake = b.free_bet_id ? 0 : Number(b.stake);
    const payout = Number(b.payout ?? 0);
    const won = b.status === "won" || (b.status === "cashed" && payout > stake);
    add(Number(b.legs) > 1 ? accas : singles, stake, payout, won);
    if (b.status === "won") {
      biggestWin = Math.max(biggestWin, payout - stake);
      bestOddsWon = Math.max(bestOddsWon, Number(b.odds));
    }
    all.push({ won: b.status === "won", at: b.settled_at });
  }
  for (const b of virtual.rows) {
    const payout = Number(b.payout ?? 0);
    add(virt, Number(b.stake), payout, b.status === "won");
    if (b.status === "won") {
      biggestWin = Math.max(biggestWin, payout - Number(b.stake));
      bestOddsWon = Math.max(bestOddsWon, Number(b.odds));
    }
    all.push({ won: b.status === "won", at: b.settled_at });
  }
  all.sort((a, b) => a.at.localeCompare(b.at));
  let longestStreak = 0, run = 0;
  for (const x of all) {
    run = x.won ? run + 1 : 0;
    longestStreak = Math.max(longestStreak, run);
  }
  return { total, groups: [singles, accas, virt], biggestWin, bestOddsWon, longestStreak, currentStreak: run };
}
