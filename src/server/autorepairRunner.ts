import "server-only";
import { recheckTips } from "./tiprecheck";
import { after } from "next/server";
import { claimRun, runAutoRepair, type RepairRun } from "./autorepair";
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
  const run = await runAutoRepair({ limits, group: { limits, boost: cfg.accaBoost, boostTop: await effectiveBoostTop(cfg.accaBoostTop) } });
  // Daily AI Tips posts to the Telegram channel (each once a day; does nothing until TELEGRAM_TIPS_CHAT is set).
  // Airtime rewards: settle claims whose answer was lost, and give referral airtime that is due.
  // Tipster Battle: grade finished picks and give last week's airtime prize (once).
  await payAmbassadorPrizes([cfg.ambassadorPrize1, cfg.ambassadorPrize2, cfg.ambassadorPrize3]).catch((e) => console.error("[ambassador prizes]", e instanceof Error ? e.message : e));
  await gradeBattle().then(() => payBattlePrize(cfg.battlePrize)).catch((e) => console.error("[battle]", e instanceof Error ? e.message : e));
  await sweepAirtime(cfg).catch((e) => console.error("[airtime rewards]", e instanceof Error ? e.message : e));
  // Prediction engine: fill/refresh the results history, store upcoming predictions, grade finished ones, retest once a day.
  await syncHistory().then(() => logPredictions()).then(() => gradePredictions()).then(() => engineBacktest()).then(() => tuneEngine()).catch((e) => console.error("[engine]", e instanceof Error ? e.message : e));
  // Expected goals from understat, for the xG twin of the team-strength model (one league per run: it is a free site).
  await syncXgHistory().catch((e) => console.error("[xg history]", e instanceof Error ? e.message : e));
  // Closing-line value: the price each pick was taken at, versus the price just before kick-off.
  await trackClosingOdds().catch((e) => console.error("[closing odds]", e instanceof Error ? e.message : e));
  // Members' own saved picks: settled from the same results, so the record under My predictions is never stale.
  await settlePicks().catch((e) => console.error("[my picks]", e instanceof Error ? e.message : e));
  // Tipster marketplace: grade sold slips once their matches are settled.
  await gradePaidTips().catch((e) => console.error("[tip market]", e instanceof Error ? e.message : e));
  // Match reminders: kick-off in 15 minutes, and the final score.
  await sendMatchReminders().catch((e) => console.error("[match reminders]", e instanceof Error ? e.message : e));
  // Markets price alerts: tell members whose price was crossed.
  await checkAlerts().catch((e) => console.error("[price alerts]", e instanceof Error ? e.message : e));
  // Morning AI Tips to members who asked for them (in batches).
  await sendTipsDigest().catch((e) => console.error("[tips digest]", e instanceof Error ? e.message : e));
  await postTipsToTelegram().catch((e) => console.error("[tips telegram]", e instanceof Error ? e.message : e));
  // Pre-kick-off re-check: about an hour before each tip's match, withdraw it openly if the latest odds have dropped it below its line.
  await recheckTips().catch((e) => console.error("[tip recheck]", e instanceof Error ? e.message : e));
  // Tipster Telegram Bot customers' own channels: today's tips and yesterday's results, under their names.
  await postToBotChannels().catch((e) => console.error("[tipster bot]", e instanceof Error ? e.message : e));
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
