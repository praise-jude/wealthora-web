import "server-only";
import { after } from "next/server";
import { payReferralGamesIfDue, paySportsRaceIfDue, payTournamentIfDue } from "./extras";
import { settleLotto } from "./lotto";
import { betLimits, getSettings } from "./settings";
import { settleBasket } from "./vbasket";
import { settleRaces } from "./vracing";
import { settleCup } from "./cup";
import { settleK80 } from "./keno80";
import { settleLw } from "./livewheel";
import { settleTennis } from "./vtennis";
import { settleBoxing } from "./vboxing";
import { settleAyo } from "./vayo";
import { finishSpecials } from "./specials";
import { sweepDuels } from "./duels";
import { sweepBills } from "./bills";
import { settleFantasy } from "./fantasy";
import { sendWeeklyReports } from "./betreport";
import { ensureTips, gradeTips } from "./aitips";
import { ensureDailyArticles } from "./autoarticles";
import { postTipsToTelegram, sendTipsDigest, weeklyAiReport } from "./tipsposter";
import { sweepAirtime } from "./airtime";
import { gradeBattle, payBattlePrize } from "./battle";
import { payAmbassadorPrizes } from "./ambassador";
import { lotto90 } from "./keno80";
import { danfo, jet, settleEnded as settleRocket } from "./crash";
import { scanFraudDaily } from "./fraudrun";
import { sweepGroups } from "./groups";
import { sweepAllSavings } from "./savings";
import { payCashbacks } from "./promotions";
import { runAutoJackpot } from "./predict";
import { fillFootballMarkets } from "./betting";
import { addPlayerMarkets, settlePlayerMarkets } from "./playerstats";
import { auditOp } from "./audit";
import { get, nowIso, op, transact } from "./appwrite";
import { payWeeklyCashback } from "./vip";
import { renewDuePro } from "./tipspro";
import { sendProReminders, sendProWinBack } from "./proreminders";
import { sendKycReminders } from "./kycreminder";
import { socialRun } from "./social";
import { archiveRun, settleMinuteMarkets, writeRoundups } from "./scores";
import { gradeCornerTips, makeCornerTips } from "./corners";
import { gradeHalfTips, makeHalfTips } from "./halftips";
import { removeExpiredPro } from "./prochannel";
import { aiOff, gameOff } from "./gamecontrols";
import { weekKey, weekStart } from "../lib/vip";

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
    await step("livewheel", () => settleLw(Date.now()));
    await step("tennis", () => settleTennis(Date.now()));
    await step("boxing", () => settleBoxing(Date.now()));
    await step("ayo", () => settleAyo(Date.now()));
    await step("specials", () => finishSpecials());
    await step("duels", () => sweepDuels());
    await step("bills", () => sweepBills());
    await step("fantasy", () => settleFantasy());
    // Football matches get the full set of markets (Bet Builder and sportsbook).
    await step("markets", () => fillFootballMarkets());
    // Goalscorer, booking and card markets on big-five matches, and settling them from the match data.
    await step("playerMarkets", () => addPlayerMarkets());
    await step("playerResults", () => settlePlayerMarkets());
    // "Result after 10/15/20 minutes" picks, from the goal minutes.
    await step("minuteResults", () => settleMinuteMarkets());
    // Weekly Jackpot: pays or refunds finished rounds and starts the next one by itself.
    await step("jackpot", () =>
      runAutoJackpot(
        { fee: cfg.autoJackpotFee * 100, housePct: cfg.autoJackpotHousePct, guarantee: cfg.autoJackpotGuarantee * 100, realMoney: cfg.realBetting },
        (action, target) => auditOp({ actor: null, action: `Weekly Jackpot: ${action}`, target }),
      ),
    );
    await step("weeklyReports", () => sendWeeklyReports());
    await step("groups", () => sweepGroups({ limits: betLimits(cfg), boost: cfg.accaBoost, boostTop: cfg.accaBoostTop }));
    await step("cashback", () => payCashbacks(cfg.freeBetMinOdds, cfg.freeBetDays));
    await step("savings", () => sweepAllSavings({ minWithdrawal: cfg.minWithdrawal, threshold: cfg.withdrawalThreshold, turnoverPct: cfg.withdrawTurnoverPct }));
    await step("lotto90", () => lotto90.settle(Date.now(), betLimits(cfg)));
    await step("rocket", () => settleRocket(Date.now(), betLimits(cfg)));
    await step("jet", () => jet.settleEnded(Date.now(), betLimits(cfg)));
    await step("danfo", () => danfo.settleEnded(Date.now(), betLimits(cfg)));
    await step("tournament", () => payTournamentIfDue([cfg.tournamentFirst, cfg.tournamentSecond, cfg.tournamentThird].map((n) => n * 100)));
    await step("sportsRace", () => paySportsRaceIfDue([cfg.sportsFirst, cfg.sportsSecond, cfg.sportsThird].map((n) => n * 100)));
    await step("referralGames", () => payReferralGamesIfDue(cfg.referralGamesPct));
    // VIP cashback on last week's net losses, paid automatically once a week (payWeeklyCashback never pays anyone twice).
    await step("vipCashback", async () => {
      const key = `cashbackRun${weekKey(weekStart(Date.now()) - 7 * 86_400_000).replace(/-/g, "")}`;
      if (await get("settings", key)) return 0;
      await transact([op.create("settings", key, { value: "running", updated_by: null, updated_at: nowIso() })]);
      return (await payWeeklyCashback()).paid;
    });
  }
  // Free AI tips run even while real-money betting is off.
  // Read & Earn: the AI posts the day's articles (fixed ids per day, so never twice).
  await step("readArticles", () => ensureDailyArticles());
  await step("aiTips", () => ensureTips());
  await step("aiTipsGraded", () => gradeTips());
  // Corner tips (information): made once a day, graded when the stats file has the match.
  await step("cornerTips", () => makeCornerTips());
  await step("cornerTipsGraded", () => gradeCornerTips());
  // First-half tips (information, own record): made once a day, graded from the half-time score.
  await step("halfTips", () => makeHalfTips());
  await step("halfTipsGraded", () => gradeHalfTips());
  await step("aiTipsTelegram", async () => (await postTipsToTelegram()).length);
  await step("aiTipsDigest", () => sendTipsDigest());
  // Monday: the weekly AI report to the admin chat (records, money result, what the AI changed by itself).
  await step("aiWeeklyReport", async () => Number(await weeklyAiReport()));
  // Pro channel: once a day, remove members whose Pro has ended (a marker row per day, so it runs once across servers).
  await step("proChannelExpired", async () => {
    const key = `proKick${new Date(Date.now() + 3_600_000).toISOString().slice(0, 10).replace(/-/g, "")}`;
    if (await get("settings", key)) return 0;
    await transact([op.create("settings", key, { value: nowIso(), updated_by: null, updated_at: nowIso() })]);
    return (await removeExpiredPro()).removed;
  });
  // Our own football archive: finished matches with full details, kept even if the paid feed ends (a few per run).
  await step("footballArchive", async () => ((await archiveRun()) === "up to date" ? 0 : 1));
  // Football hub news: yesterday's results round-ups (a few leagues per run, each written once).
  await step("footballNews", () => writeRoundups());
  // Pro renewal reminders (2 days before and on the last day) for members without auto-renew.
  await step("proReminders", () => sendProReminders());
  // KYC reminders to members who still have to send it (switched on and worded in Admin → Notifications; at most hourly).
  await step("kycReminders", () => sendKycReminders());
  // Social Media Manager: automatic score pictures from the live scores, then whatever posts are due (Admin → Social Media).
  await step("social", () => socialRun());
  // After a good Pro week (Monday), invite members whose Pro ended back, with the public record.
  await step("proWinBack", () => sendProWinBack());
  // AI Tips Pro auto-renewals (only members who switched it on; never twice per period).
  await step("proRenewals", async () => ((await aiOff("tips")) || (await gameOff("tips-pro")) ? 0 : renewDuePro({ week: cfg.proWeekPrice * 100, month: cfg.proMonthPrice * 100, quarter: cfg.proQuarterPrice * 100 })));
  await step("airtimeRewards", () => sweepAirtime(cfg));
  await step("battleGraded", () => gradeBattle());
  await step("battlePrize", () => payBattlePrize(cfg.battlePrize));
  await step("ambassadorPrizes", () => payAmbassadorPrizes([cfg.ambassadorPrize1, cfg.ambassadorPrize2, cfg.ambassadorPrize3]));
  // Once a day: look for fraud patterns and raise alerts in Admin → Fraud.
  await step("fraudScan", () => scanFraudDaily());
  return out;
}

let lastSoon = 0;
/**
 * Housekeeping without making the visitor wait: started after the page has been sent, at most once a minute per server.
 * The cron runs it too, so a quiet site is still kept up to date.
 */
export function runHousekeepingSoon(every = 60_000): void {
  if (Date.now() - lastSoon < every) return;
  lastSoon = Date.now();
  const run = () => runHousekeeping().catch((e) => console.error("[housekeeping] background run failed:", e instanceof Error ? e.message : e));
  try {
    after(run);
  } catch {
    void run();
  }
}
