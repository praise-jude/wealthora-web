import "server-only";
import { recheckTips } from "./tiprecheck";
import { after } from "next/server";
import { claimRun, runAutoRepair, type RepairRun, type RepairTask } from "./autorepair";
import { freeFeedEnabled, syncFreeFeed } from "./freefeed";
import { feedAudit } from "./feedRunner";
import { effectiveBoostTop } from "./promotions";
import { betLimits, getSettings } from "./settings";
import { get, nowIso, op, transact } from "./appwrite";
import { alertAdmins } from "./telegram";
import { postTipsToTelegram, sendTipsDigest } from "./tipsposter";
import { sweepAirtime } from "./airtime";
import { gradeBattle, payBattlePrize } from "./battle";
import { payAmbassadorPrizes } from "./ambassador";
import { engineBacktest, gradePredictions, logPredictions, syncHistory, syncXgHistory, trackClosingOdds, tuneEngine } from "./engine";
import { settlePicks } from "./picks";
import { checkAlerts } from "./markets";
import { sendMatchReminders } from "./reminders";
import { gradePaidTips } from "./tipmarket";
import { postToBotChannels } from "./tgbot";

const EVERY_MS = 10 * 60_000;
const ALERT_EVERY_MS = 6 * 3_600_000;

/** Run auto-repair now with the site's current rules, and alert the admins (at most every 6 hours) if something needs a person. */
export async function autoRepairNow(): Promise<RepairRun> {
  const cfg = await getSettings();
  const limits = betLimits(cfg);
  // The results feed first (so the checks and the tips grading see fresh results); then everything else. Each job's failure is
  // recorded in the run and alerted, and retried on the next run.
  const before: RepairTask[] = [
    { name: "Results feed", run: async () => { if (freeFeedEnabled()) await syncFreeFeed({ audit: feedAudit }); } },
  ];
  const after: RepairTask[] = [
    { name: "Ambassador prizes", run: () => payAmbassadorPrizes([cfg.ambassadorPrize1, cfg.ambassadorPrize2, cfg.ambassadorPrize3]) },
    { name: "Tipster Battle", run: () => gradeBattle().then(() => payBattlePrize(cfg.battlePrize)) },
    { name: "Airtime rewards", run: () => sweepAirtime(cfg) },
    // Prediction engine: fill/refresh the results history, store upcoming predictions, grade finished ones, retest once a day.
    { name: "Prediction engine", run: () => syncHistory().then(() => logPredictions()).then(() => gradePredictions()).then(() => engineBacktest()).then(() => tuneEngine()) },
    // Expected goals from understat, for the xG twin of the team-strength model (one league per run: it is a free site).
    { name: "xG history", run: () => syncXgHistory() },
    // Closing-line value: the price each pick was taken at, versus the price just before kick-off.
    { name: "Closing odds", run: () => trackClosingOdds() },
    // Members' own saved picks: settled from the same results, so the record under My predictions is never stale.
    { name: "My predictions", run: () => settlePicks() },
    { name: "Tip marketplace", run: () => gradePaidTips() },
    { name: "Match reminders", run: () => sendMatchReminders() },
    { name: "Price alerts", run: () => checkAlerts() },
    { name: "Daily tips alerts", run: () => sendTipsDigest() },
    { name: "Telegram tips posts", run: () => postTipsToTelegram() },
    // Pre-kick-off re-check: about an hour before each tip's match, withdraw it openly if the latest odds have dropped it below its line.
    { name: "Tip re-check", run: () => recheckTips() },
    // Tipster Telegram Bot customers' own channels: today's tips and yesterday's results, under their names.
    { name: "Tipster bot channels", run: () => postToBotChannels() },
  ];
  const run = await runAutoRepair({ limits, group: { limits, boost: cfg.accaBoost, boostTop: await effectiveBoostTop(cfg.accaBoostTop) }, before, after });
  const problems = run.items.filter((i) => i.state === "warn" || i.state === "error");
  if (problems.length) {
    const last = await get<{ value: string }>("settings", "autoRepairAlertAt").catch(() => null);
    if (!last || Date.now() - new Date(last.value).getTime() > ALERT_EVERY_MS) {
      alertAdmins("Auto-repair needs you", problems.map((p) => `• ${p.check}: ${p.detail}`).join("\n").slice(0, 1500));
      await transact([last ? op.update("settings", "autoRepairAlertAt", { value: nowIso(), updated_at: nowIso() }) : op.create("settings", "autoRepairAlertAt", { value: nowIso(), updated_by: null, updated_at: nowIso() })]).catch(() => {});
    }
  }
  return run;
}

let lastKick = 0;
/** Called by the pulse that open pages send: runs auto-repair in the background at most every 10 minutes across all servers. */
export function kickAutoRepair(): void {
  if (Date.now() - lastKick < 60_000) return;
  lastKick = Date.now();
  const go = async () => {
    if (!(await claimRun(EVERY_MS))) return;
    await autoRepairNow();
  };
  const run = () => go().then(() => undefined, (e) => console.error("[auto-repair] failed:", e instanceof Error ? e.message : e));
  try {
    after(run);
  } catch {
    void run();
  }
}
