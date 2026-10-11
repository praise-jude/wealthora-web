/**
 * Backfill / refresh the xG history the engine's second (xG) model learns from.
 *
 * syncXgHistory (src/server/engine.ts) reads finished matches we already store in match_history, fetches each
 * league-season's xG from understat (one call per league-season), and matches them to our matches by team and
 * date. It runs at most `maxLeagues` league-seasons per call and pauses between calls, so a full sweep (the five
 * covered leagues x four seasons) takes several runs rather than hammering a free site. Already-done league-seasons
 * are skipped (tracked in the engineSync setting), so this is safe to re-run.
 *
 * Usage:
 *   npm run db:sync-xg            # one league-season per run (the safe default, like the nightly job)
 *   npm run db:sync-xg -- 20      # sweep every pending league-season in one go (still paced internally)
 */
import "./load-env.ts";
import { syncXgHistory } from "../src/server/engine.ts";

const arg = Number(process.argv[2]);
const maxLeagues = Number.isFinite(arg) && arg > 0 ? Math.floor(arg) : 1;

const result = await syncXgHistory(Date.now(), maxLeagues);
console.log(`sync-xg (maxLeagues=${maxLeagues}): ${result}`);
