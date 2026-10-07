import "server-only";
import { payReferralGamesIfDue, paySportsRaceIfDue, payTournamentIfDue } from "./extras";
import { settleLotto } from "./lotto";
import { betLimits, getSettings } from "./settings";
import { settleBasket } from "./vbasket";
import { settleRaces } from "./vracing";
import { settleCup } from "./cup";
import { settleK80 } from "./keno80";
import { scanFraudDaily } from "./fraudrun";

/**
 * Housekeeping that must happen even if nobody opens a particular page: settle finished Lucky 6 and Virtual Basketball tickets,
 * and pay last week's games tournament, sports prize race and referral games share. Every step is safe to repeat (fixed ids
 * and marker rows), so it runs from the daily cron and also on visits to the Games and Leaderboard pages. Never throws.
 */
export async function runHousekeeping(): Promise<Record<string, number>> {
  const cfg = await getSettings();
  const out: Record<string, number> = {};
  const step = async (name: string, fn: () => Promise<number>) => {
    try {
      out[name] = await fn();
    } catch (e) {
      console.error(`[housekeeping] ${name} failed:`, e instanceof Error ? e.message : e);
      out[name] = -1;
    }
  };
  if (cfg.realBetting) {
    await step("lucky6", () => settleLotto(Date.now(), betLimits(cfg)));
    await step("basketball", () => settleBasket(Date.now()));
    await step("races", () => settleRaces(Date.now()));
    await step("cup", () => settleCup(Date.now()));
    await step("keno80", () => settleK80(Date.now(), betLimits(cfg)));
    await step("tournament", () => payTournamentIfDue([cfg.tournamentFirst, cfg.tournamentSecond, cfg.tournamentThird].map((n) => n * 100)));
    await step("sportsRace", () => paySportsRaceIfDue([cfg.sportsFirst, cfg.sportsSecond, cfg.sportsThird].map((n) => n * 100)));
    await step("referralGames", () => payReferralGamesIfDue(cfg.referralGamesPct));
  }
  // Once a day: look for fraud patterns and raise alerts in Admin → Fraud.
  await step("fraudScan", () => scanFraudDaily());
  return out;
}
