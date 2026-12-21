/**
 * Auto-repair: a maintenance pass that looks for things that got stuck and fixes the ones that are safe to fix by itself:
 *  - sports bets whose matches have results but weren't paid (a settlement stopped halfway) → finish paying them;
 *  - Virtual Football bets whose matches have been played (they are otherwise paid when the member next opens the page) → pay them;
 *  - every timed game (draws, wheel, virtual sports, crash) with rounds that have finished → settle them;
 *  - casino games left open for over a day (Mines, Hi-Lo, Penalty, Blackjack, Video Poker) → close them the way the player could
 *    have: cash out what they have, stand, or keep the dealt poker hand;
 *  - group tickets past their joining time → place or refund; expired free bets → mark expired;
 *  - housekeeping: expired locks, sessions, reset links and old sign-in records are cleared.
 * Problems it must not decide by itself are reported as warnings (and sent to the admins' Telegram, at most every 6 hours):
 * matches with open bets and no result long after kick-off, withdrawals stuck in processing, wallets below zero, data feed errors.
 * Every fix uses the same code members use, so nothing is paid twice (fixed ids). Each run is saved in repair_runs.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { get, list, newId, nowIso, op, Q, tableName, transact } from "./appwrite.ts";
import { finishSettlement } from "./betting.ts";
import { settleVirtual } from "./virtual.ts";
import { settleBasket } from "./vbasket.ts";
import { settleTennis } from "./vtennis.ts";
import { settleBoxing } from "./vboxing.ts";
import { settleAyo } from "./vayo.ts";
import { finishSpecials } from "./specials.ts";
import { sweepDuels } from "./duels.ts";
import { billsProvider, sweepBills, vtpassHealth } from "./bills.ts";
import { paybetaBalance, paybetaEnabled, paybetaIsTest } from "./paybeta.ts";
import { aiOff, gameOff } from "./gamecontrols.ts";
import { tipsDay } from "./aitips.ts";
import { settleFantasy } from "./fantasy.ts";
import { ensureTips, gradeTips } from "./aitips.ts";
import { ensureDailyArticles } from "./autoarticles.ts";
import { settleRaces } from "./vracing.ts";
import { settleCup } from "./cup.ts";
import { settleLotto } from "./lotto.ts";
import { keno80, lotto90 } from "./keno80.ts";
import { settleLw } from "./livewheel.ts";
import { danfo, jet, settleEnded } from "./crash.ts";
import { cashOutMines } from "./games.ts";
import { blackjackMove, hiloMove, penaltyMove, pokerDraw, whotCount } from "./cards.ts";
import { sweepGroups, type GroupRules } from "./groups.ts";
import { sql } from "./sql.ts";
import { seal, secretsKeySet, unseal } from "./secrets.ts";
import { historyCoverage } from "./engine.ts";
import { feedEnabled, getFeedState } from "./feed.ts";
import { freeFeedEnabled, freeFeedState } from "./freefeed.ts";
import { settlesAt } from "../lib/virtual.ts";
import { LIVE_SYNC_MS, syncLive } from "./live.ts";
import type { BetLimits } from "../lib/betting.ts";

export type RepairItem = { check: string; state: "ok" | "fixed" | "warn" | "error"; detail: string };
export type RepairRun = { id: string; at: string; ms: number; items: RepairItem[]; fixed: number; warnings: number; errors: number };
/** A background job the runner hands in: `before` jobs run ahead of the checks (the feed, so results are in), `after` jobs once
 * they are done. Every failure is recorded in the run (and alerted), never just written to a log nobody reads. */
export type RepairTask = { name: string; run: () => Promise<unknown> };
export type RepairRules = { limits: BetLimits; group: GroupRules; before?: RepairTask[]; after?: RepairTask[] };

const DAY = 86_400_000;
const n = (r: { rows: { n: number | string }[] }) => Number(r.rows[0]?.n ?? 0);

export async function runAutoRepair(rules: RepairRules, now = Date.now()): Promise<RepairRun> {
  const t0 = Date.now();
  const items: RepairItem[] = [];
  const step = async (check: string, fn: () => Promise<Omit<RepairItem, "check">>) => {
    try {
      items.push({ check, ...(await fn()) });
    } catch (e) {
      items.push({ check, state: "error", detail: e instanceof Error ? e.message.slice(0, 200) : String(e) });
    }
  };
  const iso = new Date(now).toISOString();
  const jobs = async (tasks: RepairTask[] = []) => {
    const failed: string[] = [];
    for (const t of tasks) {
      try {
        await t.run();
      } catch (e) {
        failed.push(`${t.name} (${(e instanceof Error ? e.message : String(e)).slice(0, 100)})`);
      }
    }
    return failed;
  };

  // 0. Watchdog: when did auto-repair last run? Without visitors only the heartbeat starts it; a long gap means that stopped.
  await step("Auto-repair heartbeat", async () => {
    const last = await sql<{ at: string | null }>(`SELECT MAX(at) AS at FROM ${tableName("repair_runs")}`);
    const at = last.rows[0]?.at ? Date.parse(String(last.rows[0].at)) : NaN;
    if (!Number.isFinite(at)) return { state: "ok", detail: "First run." };
    const gap = (now - at) / 3_600_000;
    return gap > 2
      ? { state: "warn", detail: `Auto-repair hadn't run for ${gap.toFixed(1)} hours before this run. It runs every 10 minutes from the server's 5-minute pulse (/etc/cron.d/wealthora on the VPS): check that the site and the server's cron are running.` }
      : { state: "ok", detail: `Running on time (previous run ${Math.round(gap * 60)} minutes ago).` };
  });
  const beforeFailed = await jobs(rules.before);

  // 1. Sports results that weren't fully paid.
  await step("Sports results paid", async () => {
    const r = await sql<{ id: string }>(
      // Goalscorer, booking and card picks wait for the match's event data on purpose (playerstats.ts settles them).
      `SELECT DISTINCT f.id FROM ${tableName("fixtures")} f JOIN ${tableName("bet_legs")} l ON l.fixture_id = f.id AND l.status = 'open'
        WHERE (f.status = 'void' OR (f.status = 'settled' AND l.market NOT IN ('gs', 'bk') AND l.market NOT LIKE 'cd%')) LIMIT 25`,
    );
    for (const { id } of r.rows) await finishSettlement(id);
    return r.rows.length ? { state: "fixed", detail: `Finished paying ${r.rows.length} match${r.rows.length === 1 ? "" : "es"} whose settlement had stopped halfway.` } : { state: "ok", detail: "Every settled match has been paid." };
  });

  // 2. Sports bets left open though every pick is decided.
  await step("Sports bets complete", async () => {
    const q = () => sql<{ id: string; fixture_id: string }>(
      `SELECT b.id, (SELECT l.fixture_id FROM ${tableName("bet_legs")} l WHERE l.bet_id = b.id LIMIT 1) AS fixture_id FROM ${tableName("bets")} b
        WHERE b.status = 'open' AND EXISTS (SELECT 1 FROM ${tableName("bet_legs")} l WHERE l.bet_id = b.id)
          AND NOT EXISTS (SELECT 1 FROM ${tableName("bet_legs")} l WHERE l.bet_id = b.id AND l.status = 'open') LIMIT 25`,
    );
    const before = await q();
    for (const x of before.rows) if (x.fixture_id) await finishSettlement(x.fixture_id);
    const after = await q();
    if (after.rows.length) return { state: "warn", detail: `${after.rows.length} bet${after.rows.length === 1 ? " has" : "s have"} every pick decided but couldn't be closed automatically. Check them in Admin → Sportsbook.` };
    return before.rows.length ? { state: "fixed", detail: `Closed and paid ${before.rows.length} bet${before.rows.length === 1 ? "" : "s"}.` } : { state: "ok", detail: "No bet is waiting with all its picks decided." };
  });

  // 3. Virtual Football bets whose matches have been played.
  await step("Virtual Football paid", async () => {
    const r = await sql<{ user_id: string; round: number }>(`SELECT user_id, MIN(round)::bigint AS round FROM ${tableName("virtual_bets")} WHERE status = 'open' GROUP BY user_id LIMIT 200`);
    const due = r.rows.filter((x) => now >= settlesAt(Number(x.round)));
    let done = 0;
    for (const x of due) done += await settleVirtual(x.user_id, now);
    return done ? { state: "fixed", detail: `Paid out ${done} finished Virtual Football bet${done === 1 ? "" : "s"} for members who hadn't come back yet.` } : { state: "ok", detail: "No finished Virtual Football bet is waiting." };
  });

  // 4. Timed games with finished rounds.
  await step("Timed games settled", async () => {
    const counts: [string, number][] = [];
    for (const [name, fn] of [
      ["Lucky 6", () => settleLotto(now, rules.limits)], ["Keno 80", () => keno80.settle(now, rules.limits)], ["Lotto 5/90", () => lotto90.settle(now, rules.limits)],
      ["Live Wheel", () => settleLw(now)], ["Basketball", () => settleBasket(now)], ["Tennis", () => settleTennis(now)], ["Boxing", () => settleBoxing(now)], ["Ayo", () => settleAyo(now)], ["Specials", () => finishSpecials()], ["Duels", () => sweepDuels(now)], ["Airtime and bills", () => sweepBills(now)], ["Fantasy 5", () => settleFantasy(now)], ["AI tips graded", () => gradeTips(now)], ["AI tips made", () => ensureTips(now)], ["Read & Earn articles", () => ensureDailyArticles(new Date(now))],
      ["Racing", () => settleRaces(now)], ["Nations Cup", () => settleCup(now)], ["Rocket", () => settleEnded(now, rules.limits)], ["Jet", () => jet.settleEnded(now, rules.limits)], ["Danfo Rush", () => danfo.settleEnded(now, rules.limits)],
    ] as [string, () => Promise<number>][]) {
      const c = await fn();
      if (c) counts.push([name, c]);
    }
    return counts.length ? { state: "fixed", detail: `Settled ${counts.map(([g, c]) => `${c} ${g}`).join(", ")}.` } : { state: "ok", detail: "Every finished round has been settled." };
  });

  // 5. Casino games abandoned for over a day: close them the way the player could have (cash out, stand, keep the poker hand).
  //    A game where the player never made a move (no tile, guess or kick) can't be cashed out, so its stake is refunded.
  await step("Abandoned games closed", async () => {
    const old = new Date(now - DAY).toISOString();
    const q = () => sql<{ n: number }>(
      `SELECT (SELECT COUNT(*) FROM ${tableName("mines_games")} WHERE status = 'open' AND created_at < $1) + (SELECT COUNT(*) FROM ${tableName("card_games")} WHERE status = 'open' AND created_at < $1) AS n`,
      [old],
    );
    const before = n(await q());
    if (!before) return { state: "ok", detail: "No game has been left open." };
    const mines = await sql<{ user_id: string }>(`SELECT user_id FROM ${tableName("mines_games")} WHERE status = 'open' AND created_at < $1 LIMIT 50`, [old]);
    const cards = await sql<{ user_id: string; game: string }>(`SELECT user_id, game FROM ${tableName("card_games")} WHERE status = 'open' AND created_at < $1 LIMIT 50`, [old]);
    for (const m of mines.rows) await cashOutMines(m.user_id, rules.limits);
    for (const c of cards.rows) {
      if (c.game === "hilo") await hiloMove(c.user_id, "cash", rules.limits);
      else if (c.game === "penalty") await penaltyMove(c.user_id, "cash", rules.limits);
      else if (c.game === "blackjack") await blackjackMove(c.user_id, "stand", rules.limits);
      else if (c.game === "poker") await pokerDraw(c.user_id, [true, true, true, true, true], rules.limits);
      else if (c.game === "whot") await whotCount(c.user_id, rules.limits);
    }
    // Whatever is still open had no move made: refund the stake (fixed ids, so never twice).
    const untouched = [
      ...(await sql<{ id: string; user_id: string; stake: number; ref: string }>(`SELECT id, user_id, stake, ref FROM ${tableName("mines_games")} WHERE status = 'open' AND created_at < $1 LIMIT 50`, [old])).rows.map((g) => ({ ...g, table: "mines_games" })),
      ...(await sql<{ id: string; user_id: string; stake: number; ref: string }>(`SELECT id, user_id, stake, ref FROM ${tableName("card_games")} WHERE status = 'open' AND created_at < $1 LIMIT 50`, [old])).rows.map((g) => ({ ...g, table: "card_games" })),
    ];
    const at = nowIso();
    for (const g of untouched) {
      await transact([
        op.update(g.table, g.id, { status: "void", mult: 100, payout: Number(g.stake), settled_at: at }),
        op.create("ledger_entries", `ab${g.id}`.slice(0, 80), { user_id: g.user_id, wallet: "funding", amount: Number(g.stake), kind: "game_win", status: "completed", ref: `${g.ref}-R`, description: `Stake returned · game ${g.ref} was left unplayed`, provider: "games", created_at: at }),
        op.create("notifications", newId(), { user_id: g.user_id, title: "Unfinished game closed", body: `Your game ${g.ref} was left unplayed for a day, so we closed it and returned your stake.`, read_at: null, created_at: at }),
      ]).catch(() => {});
    }
    const closed = before - n(await q());
    return closed
      ? { state: "fixed", detail: `Closed ${closed} game${closed === 1 ? "" : "s"} left open for over a day (cashed out what the player had, stood, or returned the stake if no move was made).` }
      : { state: "warn", detail: `${before} game${before === 1 ? " is" : "s are"} open for over a day and couldn't be closed automatically.` };
  });

  // 6. Group tickets and free bets.
  await step("Group tickets and free bets", async () => {
    const groups = await sweepGroups(rules.group);
    const fb = await sql(`UPDATE ${tableName("free_bets")} SET status = 'expired' WHERE status = 'available' AND expires_at < $1`, [iso]);
    const done = groups + (fb.rowCount ?? 0);
    return done ? { state: "fixed", detail: `${groups ? `Placed or refunded ${groups} group ticket${groups === 1 ? "" : "s"}. ` : ""}${fb.rowCount ? `Marked ${fb.rowCount} free bet${fb.rowCount === 1 ? "" : "s"} expired.` : ""}`.trim() } : { state: "ok", detail: "Nothing waiting." };
  });

  // 7. Tidying.
  await step("Tidy-up", async () => {
    const locks = await sql(`DELETE FROM ${tableName("locks")} WHERE expires_at < $1`, [new Date(now - 60_000).toISOString()]);
    const sessions = await sql(`DELETE FROM ${tableName("sessions")} WHERE expires_at < $1`, [iso]);
    const resets = await sql(`DELETE FROM ${tableName("password_resets")} WHERE expires_at < $1`, [new Date(now - DAY).toISOString()]);
    const attempts = await sql(`DELETE FROM ${tableName("login_attempts")} WHERE created_at < $1`, [new Date(now - 30 * DAY).toISOString()]);
    // Keep the tables the newer features fill from growing without end: visitor logs 180 days, API call counts 120 days,
    // match-page AI questions 30 days (none of these hold money or anything a member needs later).
    const visits = await sql(`DELETE FROM ${tableName("site_visits")} WHERE created_at < $1`, [new Date(now - 180 * DAY).toISOString()]).catch(() => ({ rowCount: 0 }));
    const usage = await sql(`DELETE FROM ${tableName("api_usage")} WHERE day < $1`, [new Date(now - 120 * DAY).toISOString().slice(0, 10)]).catch(() => ({ rowCount: 0 }));
    const asks = await sql(`DELETE FROM ${tableName("match_asks")} WHERE created_at < $1`, [new Date(now - 30 * DAY).toISOString()]).catch(() => ({ rowCount: 0 }));
    // Auto-repair's own history: 30 days is plenty (System Health shows the latest runs).
    const runs = await sql(`DELETE FROM ${tableName("repair_runs")} WHERE at < $1`, [new Date(now - 30 * DAY).toISOString()]).catch(() => ({ rowCount: 0 }));
    const old = (visits.rowCount ?? 0) + (usage.rowCount ?? 0) + (asks.rowCount ?? 0) + (runs.rowCount ?? 0);
    const total = (locks.rowCount ?? 0) + (sessions.rowCount ?? 0) + (resets.rowCount ?? 0) + (attempts.rowCount ?? 0) + old;
    return { state: "ok", detail: total ? `Cleared ${locks.rowCount ?? 0} expired locks, ${sessions.rowCount ?? 0} expired sessions, ${resets.rowCount ?? 0} old reset links, ${attempts.rowCount ?? 0} old sign-in records${old ? ` and ${old} old visit/API/AI-question rows` : ""}.` : "Nothing to clear." };
  });

  // 8. Things a person must look at.
  await step("Matches waiting for a result", async () => {
    const r = await sql<{ n: number }>(
      `SELECT COUNT(DISTINCT f.id)::int AS n FROM ${tableName("fixtures")} f JOIN ${tableName("bet_legs")} l ON l.fixture_id = f.id AND l.status = 'open'
        WHERE f.status IN ('open', 'closed') AND f.starts_at < $1`,
      [new Date(now - 12 * 3_600_000).toISOString()],
    );
    return n(r) ? { state: "warn", detail: `${n(r)} match${n(r) === 1 ? " has" : "es have"} open bets and no result 12+ hours after kick-off. Results come in automatically; a match with no result 3 days after kick-off is cancelled with stakes returned. See "Results coming in".` } : { state: "ok", detail: "No old match is waiting for a result." };
  });
  // Every match past full time, bets or not (AI tips, Pro record, predictions and match pages wait on them too).
  await step("Results coming in", async () => {
    const r = await sql<{ league: string; starts_at: string }>(
      // Tips-only leagues are left out: their results are published days later, on purpose.
      `SELECT league, starts_at FROM ${tableName("fixtures")} WHERE status IN ('open', 'closed') AND starts_at < $1 AND starts_at > $2 AND COALESCE(ext_id, '') NOT LIKE 'free:csv:%' ORDER BY starts_at LIMIT 500`,
      [new Date(now - 6 * 3_600_000).toISOString(), new Date(now - 30 * DAY).toISOString()],
    );
    const tips = await sql<{ n: number; old: number }>(
      `SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE starts_at < $2)::int AS old FROM ${tableName("ai_tips")} WHERE result = 'pending' AND starts_at < $1 AND fixture_id NOT IN (SELECT id FROM ${tableName("fixtures")} WHERE ext_id LIKE 'free:csv:%')`,
      [new Date(now - 6 * 3_600_000).toISOString(), new Date(now - DAY).toISOString()],
    );
    const waitingTips = Number(tips.rows[0]?.n ?? 0), oldTips = Number(tips.rows[0]?.old ?? 0);
    if (!r.rows.length && !waitingTips) return { state: "ok", detail: "Every finished match has its result and every finished AI tip is graded." };
    const byLeague = new Map<string, number>();
    for (const x of r.rows) byLeague.set(x.league, (byLeague.get(x.league) ?? 0) + 1);
    const leagues = [...byLeague].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([l, c]) => `${l} ${c}`).join(", ");
    const old = r.rows.filter((x) => Date.parse(x.starts_at) < now - DAY).length;
    const st = freeFeedEnabled() ? await freeFeedState().catch(() => null) : null;
    const credits = st?.credits != null && st.credits < 10 ? ` The free odds credits are nearly used up (${st.credits} left), so results for leagues that only The Odds API reports (Europa and Conference League, NBA, NHL, tennis…) can be late until they reset next month.` : "";
    const detail = `${r.rows.length} match${r.rows.length === 1 ? "" : "es"} past full time without a result${leagues ? ` (${leagues})` : ""}; ${waitingTips} AI tip${waitingTips === 1 ? "" : "s"} waiting for one. The feed is asked again on every run; anything without a result 3 days after kick-off is cancelled automatically.${credits}`;
    return old || oldTips ? { state: "warn", detail } : { state: "ok", detail };
  });
  await step("Withdrawals in progress", async () => {
    const r = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("withdrawals")} WHERE status = 'processing' AND created_at < $1`, [new Date(now - DAY).toISOString()]);
    return n(r) ? { state: "warn", detail: `${n(r)} withdrawal${n(r) === 1 ? " has" : "s have"} been "processing" for over a day. Check them in Admin → Withdrawals.` } : { state: "ok", detail: "No withdrawal is stuck." };
  });
  await step("Wallets", async () => {
    const r = await sql<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM (SELECT l.user_id, SUM(l.amount) AS b FROM ${tableName("ledger_entries")} l JOIN ${tableName("users")} u ON u.id = l.user_id
        WHERE l.wallet = 'funding' AND l.status = 'completed' AND u.email NOT LIKE '%@t.test' GROUP BY l.user_id) x WHERE b < 0`,
    );
    return n(r) ? { state: "warn", detail: `${n(r)} wallet${n(r) === 1 ? " is" : "s are"} below zero. Look at their transactions in Admin → Users.` } : { state: "ok", detail: "No wallet is below zero." };
  });
  // Security: two-step secrets saved before SECRETS_KEY was set are encrypted as soon as it is; test accounts are flagged.
  await step("Security", async () => {
    const plain = await sql<{ id: string; totp_secret: string }>(`SELECT id, totp_secret FROM ${tableName("users")} WHERE totp_secret LIKE 'p.%' LIMIT 200`);
    let sealed = 0;
    if (secretsKeySet()) {
      for (const u of plain.rows) {
        const secret = unseal(u.totp_secret);
        if (!secret) continue;
        await sql(`UPDATE ${tableName("users")} SET totp_secret = $2 WHERE id = $1 AND totp_secret = $3`, [u.id, seal(secret), u.totp_secret]);
        sealed++;
      }
    }
    const test = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("users")} WHERE email LIKE '%@wealthora.test'`);
    const parts: string[] = [];
    if (!secretsKeySet()) parts.push(`SECRETS_KEY isn't set in the server settings, so two-step login secrets are stored unencrypted${plain.rows.length ? ` (${plain.rows.length} account${plain.rows.length === 1 ? "" : "s"})` : ""}. Add a long random SECRETS_KEY and redeploy; they're encrypted automatically.`);
    if (n(test) && process.env.NODE_ENV === "production" && !process.env.TABLE_PREFIX) parts.push(`${n(test)} demo/test account${n(test) === 1 ? "" : "s"} (@wealthora.test) exist. They can't sign in on the live site, but you can disable them in Admin → Users.`);
    if (parts.length) return { state: "warn", detail: parts.join(" ") };
    return { state: sealed ? "fixed" : "ok", detail: sealed ? `Encrypted ${sealed} two-step secret${sealed === 1 ? "" : "s"}.` : "Two-step secrets are encrypted; no test accounts." };
  });
  await step("Prediction engine", async () => {
    const c = await historyCoverage();
    const total = c.leagues.reduce((s, l) => s + l.matches, 0);
    if (c.error) return { state: "warn", detail: `Couldn't load results history: ${c.error.slice(0, 160)}. It retries every 10 minutes; check FOOTBALL_DATA_KEY in the server settings if it keeps failing.` };
    const stale = c.leagues.filter((l) => !l.last || now - Date.parse(l.last) > 21 * DAY);
    if (!total) return { state: "ok", detail: "Loading results history (a few leagues every 10 minutes)." };
    return { state: "ok", detail: `${total.toLocaleString("en-US")} past results across ${c.leagues.filter((l) => l.matches).length} leagues.${stale.length ? ` Not updated in 3 weeks (break or off-season?): ${stale.map((l) => l.name).join(", ")}.` : ""}` };
  });
  // 9. The newer features: anything a person needs to act on.
  await step("Airtime and bills", async () => {
    if (await gameOff("bills")) return { state: "ok", detail: "Switched off in Game controls." };
    // The warning level is Admin → Settings → Business "Bills provider wallet: warn below" (₦10,000 unless changed; 0 = never).
    const lowRow = await get<{ value: string }>("settings", "billsLowBalance").catch(() => null);
    const lowN = lowRow ? Number(lowRow.value) : 10_000;
    const low = Number.isFinite(lowN) && lowN >= 0 ? Math.round(lowN * 100) : 10_000 * 100;
    if (billsProvider() === "paybeta") {
      const b = await paybetaBalance();
      const stuck = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("bill_payments")} WHERE status = 'pending' AND created_at < $1`, [new Date(now - 3_600_000).toISOString()]);
      if (!b.ok) return { state: "warn", detail: `Paybeta didn't answer (${b.error.slice(0, 80)}). Members' payments will fail and be refunded: check PAYBETA_API_KEY in the server settings, or switch "Airtime and bills" off.` };
      const parts: string[] = [];
      if (low && b.balanceKobo < low) parts.push(`Paybeta wallet is low: ₦${(b.balanceKobo / 100).toLocaleString("en-US")}. Fund it at console.paybeta.ng or payments will fail.`);
      if (n(stuck)) parts.push(`${n(stuck)} payment${n(stuck) === 1 ? " has" : "s have"} waited over an hour for Paybeta. They finish or refund by themselves; check them on console.paybeta.ng if they stay.`);
      return parts.length ? { state: "warn", detail: parts.join(" ") } : { state: "ok", detail: `Paybeta connected${paybetaIsTest() ? " (sandbox)" : ""} · wallet ₦${(b.balanceKobo / 100).toLocaleString("en-US")}.` };
    }
    if (paybetaEnabled() && paybetaIsTest() && !billsProvider()) return { state: "warn", detail: "Only a Paybeta sandbox key (PB_TEST_) is set, so Airtime & Bills stays off on the live site. Put the live key (pb_live_…) in PAYBETA_API_KEY in the server settings." };
    const h = await vtpassHealth();
    if (!h) return { state: "ok", detail: "Not in use (VTpass keys not set)." };
    const stuck = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("bill_payments")} WHERE status = 'pending' AND created_at < $1`, [new Date(now - 3_600_000).toISOString()]);
    if (!h.ok) return { state: "warn", detail: `VTpass refused the keys (${h.error.slice(0, 80)}). Members' payments will fail and be refunded: check the keys in the server settings, or switch "Airtime and bills" off.` };
    const parts: string[] = [];
    if (low && h.balance < low) parts.push(`VTpass wallet is low: ₦${(h.balance / 100).toLocaleString("en-US")}. Fund it at vtpass.com or payments will fail.`);
    if (n(stuck)) parts.push(`${n(stuck)} payment${n(stuck) === 1 ? " has" : "s have"} waited over an hour for VTpass. They finish or refund by themselves; check them on vtpass.com if they stay.`);
    return parts.length ? { state: "warn", detail: parts.join(" ") } : { state: "ok", detail: `VTpass connected · wallet ₦${(h.balance / 100).toLocaleString("en-US")}.` };
  });
  await step("Specials waiting to be settled", async () => {
    const r = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("specials")} WHERE status = 'open' AND closes_at < $1`, [new Date(now - 2 * DAY).toISOString()]);
    return n(r) ? { state: "warn", detail: `${n(r)} special${n(r) === 1 ? " closed" : "s closed"} over 2 days ago and ${n(r) === 1 ? "is" : "are"} not settled. Settle or void in Admin → Specials so members are paid.` } : { state: "ok", detail: "No special is waiting." };
  });
  await step("Duels waiting for a result", async () => {
    const r = await sql<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM ${tableName("duels")} d JOIN ${tableName("fixtures")} f ON f.id = d.fixture_id WHERE d.status = 'matched' AND f.status IN ('open', 'closed') AND f.starts_at < $1`,
      [new Date(now - DAY).toISOString()],
    );
    return n(r) ? { state: "warn", detail: `${n(r)} duel${n(r) === 1 ? " is" : "s are"} waiting on a match with no result a day after kick-off. Enter the result (or void the match) in Admin → Sportsbook.` } : { state: "ok", detail: "No duel is stuck." };
  });
  await step("Fantasy 5 contests", async () => {
    const old = new Date(now - 3 * DAY + 3_600_000).toISOString().slice(0, 10);
    const r = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("fantasy_entries")} WHERE status = 'open' AND day < $1`, [old]);
    return n(r) ? { state: "warn", detail: `${n(r)} Fantasy 5 entr${n(r) === 1 ? "y is" : "ies are"} still open 3+ days later. Check that their matches have results in Admin → Sportsbook.` } : { state: "ok", detail: "Every finished contest is paid." };
  });
  await step("AI Tips", async () => {
    if (await aiOff("tips")) return { state: "ok", detail: "Paused in Game controls." };
    const day = tipsDay(now);
    const t = await sql<{ n: number; plain: number }>(`SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE reason LIKE 'Our model expects%')::int AS plain FROM ${tableName("ai_tips")} WHERE day = $1`, [day]);
    const made = Number(t.rows[0]?.n ?? 0), plain = Number(t.rows[0]?.plain ?? 0);
    const lagosHour = new Date(now + 3_600_000).getUTCHours();
    if (!made && lagosHour >= 10) {
      const fx = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("fixtures")} WHERE status = 'open' AND sport ILIKE 'football' AND starts_at > $1 AND starts_at < $2`, [iso, new Date(Date.parse(`${day}T00:00:00+01:00`) + DAY).toISOString()]);
      return n(fx) ? { state: "warn", detail: `No tips today although ${n(fx)} football matches are coming up: their odds may be missing (check the sports feed).` } : { state: "ok", detail: "No football matches left today, so no tips." };
    }
    if (made && plain === made) return { state: "warn", detail: `${made} tips today, but the AI didn't write the reasons (plain text used). Check the AI key in Admin → System Health.` };
    return { state: "ok", detail: made ? `${made} tips published today.` : "Tips are made from 10:00 when matches are available." };
  });
  // 10. Developer API: renewal reminders, keys hitting their limit, businesses waiting for bills approval.
  await step("Developer API", async () => {
    if (await gameOff("api")) return { state: "ok", detail: "Paused in Game controls." };
    const today = new Date(now).toISOString().slice(0, 10);
    const calls = await sql<{ n: number; keys: number }>(`SELECT COALESCE(SUM(n), 0)::int AS n, COUNT(*)::int AS keys FROM ${tableName("api_usage")} WHERE day = $1`, [today]);
    // Plans ending within 3 days: one reminder per customer per plan end (fixed notification id).
    const ending = await sql<{ id: string; plan: string; paid_until: string }>(
      `SELECT id, plan, paid_until FROM ${tableName("api_accounts")} WHERE plan IS NOT NULL AND paid_until > $1 AND paid_until < $2`,
      [iso, new Date(now + 3 * DAY).toISOString()],
    );
    let reminded = 0;
    for (const a of ending.rows) {
      const nid = `apx${a.id}${String(a.paid_until).slice(0, 10).replace(/-/g, "")}`.slice(0, 80);
      try {
        const ends = new Date(a.paid_until).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long" });
        await transact([op.create("notifications", nid, { user_id: a.id, title: "Your API plan ends soon", body: `Your ${a.plan} developer API plan ends on ${ends}. Extend it in Dashboard → Developer API so your apps keep working.`, read_at: null, created_at: nowIso() })]);
        reminded++;
      } catch {
        // already reminded for this plan end
      }
    }
    const capped = await sql<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM ${tableName("api_usage")} g LEFT JOIN ${tableName("api_accounts")} a ON a.id = g.user_id
        WHERE g.day = $1 AND g.n > CASE WHEN a.plan = 'pro' AND a.paid_until > $2 THEN 10000 WHEN a.plan = 'starter' AND a.paid_until > $2 THEN 1000 ELSE 200 END`,
      [today, iso],
    );
    const waiting = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("api_accounts")} WHERE company IS NOT NULL AND COALESCE(bills, false) = false`);
    const keys = Number(calls.rows[0]?.keys ?? 0);
    const notes = [`${Number(calls.rows[0]?.n ?? 0).toLocaleString("en-US")} API calls today from ${keys} key${keys === 1 ? "" : "s"}`];
    if (reminded) notes.push(`reminded ${reminded} customer${reminded === 1 ? "" : "s"} whose plan ends within 3 days`);
    const warn: string[] = [];
    if (n(capped)) warn.push(`${n(capped)} key${n(capped) === 1 ? " hit its" : "s hit their"} daily limit today (calls above it are refused): they may need a bigger plan.`);
    if (n(waiting)) warn.push(`${n(waiting)} business${n(waiting) === 1 ? " is" : "es are"} waiting for bills API approval in Admin → Developer API.`);
    return warn.length ? { state: "warn", detail: `${notes.join("; ")}. ${warn.join(" ")}` } : { state: reminded ? "fixed" : "ok", detail: `${notes.join("; ")}.` };
  });
  // 11. Things only an admin can do: reviews to check, operators who asked about the games.
  await step("Waiting for an admin", async () => {
    const reviews = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("reviews")} WHERE status = 'pending'`);
    const leads = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("partner_leads")} WHERE created_at > $1`, [new Date(now - 7 * DAY).toISOString()]);
    const parts: string[] = [];
    if (n(reviews)) parts.push(`${n(reviews)} member review${n(reviews) === 1 ? "" : "s"} to approve or hide (Admin → Content)`);
    if (n(leads)) parts.push(`${n(leads)} games-partner enquir${n(leads) === 1 ? "y" : "ies"} this week (Admin → Developer API)`);
    return parts.length ? { state: "warn", detail: `${parts.join("; ")}.` } : { state: "ok", detail: "Nothing waiting." };
  });
  // 12. The daily posts: Telegram channel and members' AI Tips alerts went out once today's tips were ready.
  await step("Daily tips posts", async () => {
    if (await aiOff("tips")) return { state: "ok", detail: "AI Tips paused." };
    const lagosHour = new Date(now + 3_600_000).getUTCHours();
    if (lagosHour < 10) return { state: "ok", detail: "Posts go out from 08:00; checked after 10:00." };
    const day = tipsDay(now);
    const pending = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("ai_tips")} WHERE day = $1 AND result = 'pending' AND pro IS NOT TRUE`, [day]);
    // Only free tips are sent in the alerts and the digest (Pro tips are for Pro members), so a day with Pro tips only has nothing to post.
    if (n(pending) < 1) return { state: "ok", detail: "No free tips still to play today: nothing to post." };
    const mark = day.replace(/-/g, "");
    const [tg, digest, optedIn] = await Promise.all([
      sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("settings")} WHERE id = $1`, [`tgTips${mark}`]),
      sql<{ value: string }>(`SELECT value FROM ${tableName("settings")} WHERE id = $1`, [`tipsDigest${mark}`]),
      sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("users")} WHERE notify_tips IS TRUE`),
    ]);
    const warn: string[] = [];
    if (process.env.TELEGRAM_TIPS_CHAT && !(await gameOff("telegram")) && !n(tg)) warn.push("today's tips are not on the Telegram channel yet (see the channel card in System Health)");
    if (n(optedIn) && !(await gameOff("tipsalerts")) && !/"done":true/.test(digest.rows[0]?.value ?? "")) warn.push(`the Daily AI Tips alerts to ${n(optedIn)} member${n(optedIn) === 1 ? "" : "s"} have not finished`);
    return warn.length ? { state: "warn", detail: `${warn.join("; ")}.` } : { state: "ok", detail: "Today's tips are posted and sent." };
  });
  await step("Free football feed", async () => {
    if (!freeFeedEnabled()) return { state: "ok", detail: "Not in use (FOOTBALL_DATA_KEY not set)." };
    const st = await freeFeedState();
    if (st.error) return { state: "warn", detail: `Last sync failed: ${st.error.slice(0, 160)}` };
    // Few credits is normal on the free plan (500 a month), and football is priced from a free file anyway: information, not a warning.
    const monthEnd = new Date(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() + 1, 1).getTime();
    const daysLeft = Math.max(1, Math.ceil((monthEnd - now) / DAY));
    if (st.credits !== null && daysLeft > 3 && st.credits < 3 * daysLeft) return { state: "ok", detail: `Free plan: ${st.credits} odds credits left with ${daysLeft} days to go (normal; they reset on the 1st): Europa League, Conference League, Brazil and other sports may lack odds or results until they reset. The Premier League and other big leagues keep working.` };
    return { state: "ok", detail: `${st.summary}${st.credits !== null ? ` · ${st.credits} odds credits left this month` : ""}${st.lastRun ? ` · last sync ${new Date(st.lastRun).toLocaleString("en-GB", { timeZone: "Africa/Lagos" })}` : ""}` };
  });
  await step("Sports data feed", async () => {
    if (!feedEnabled()) return { state: "ok", detail: "Feed not in use." };
    const st = await getFeedState();
    if (st.error) return { state: "warn", detail: `Last sync failed: ${st.error.slice(0, 160)}` };
    return { state: "ok", detail: st.lastRun ? `Last sync ${new Date(st.lastRun).toLocaleString("en-GB", { timeZone: "Africa/Lagos" })}.` : "No sync yet." };
  });

  // Live odds: the live-score loop must keep running while matches are live, and every live match needs its score.
  await step("Live odds", async () => {
    const live = await sql<{ id: string; home: string; away: string; open: number | string; updated: string; starts_at: string }>(
      `SELECT f.id, f.home, f.away, f.starts_at, f._updated_at AS updated,
              (SELECT COUNT(*) FROM ${tableName("selections")} s WHERE s.fixture_id = f.id AND s.status = 'open') AS open
         FROM ${tableName("fixtures")} f
        WHERE f.in_play = true AND f.status = 'open' AND f.starts_at < $1 AND f.starts_at > $2`,
      [iso, new Date(now - 150 * 60_000).toISOString()],
    );
    if (!live.rows.length) return { state: "ok", detail: "No live matches right now." };
    const st = await get<{ value: string }>("settings", "liveSyncAt").catch(() => null);
    const age = st ? now - Date.parse(st.value) : Infinity;
    let restarted = false;
    if (age > 5 * LIVE_SYNC_MS) {
      await syncLive({ autoLive: false, now });
      restarted = true;
    }
    // A match kicked off 10+ minutes ago with every price paused and no update for 15 minutes: its live score isn't arriving.
    // Its odds stay paused (nobody can bet on a stale score), so this is a warning, not a danger.
    const stuck = live.rows.filter((r) => Number(r.open) === 0 && now - Date.parse(r.starts_at) > 10 * 60_000 && now - Date.parse(r.updated) > 15 * 60_000);
    if (stuck.length)
      return { state: "warn", detail: `No live score for ${stuck.length} live match${stuck.length === 1 ? "" : "es"} (${stuck.slice(0, 3).map((r) => `${r.home} v ${r.away}`).join(", ")}) for 15+ minutes. Their odds are paused, so no bet can be placed on an old score; they reopen by themselves when the score is back.` };
    return restarted
      ? { state: "fixed", detail: `The live-score loop had stopped for ${Math.round(age / 60_000)} minutes during ${live.rows.length} live match${live.rows.length === 1 ? "" : "es"}; restarted it.` }
      : { state: "ok", detail: `${live.rows.length} live match${live.rows.length === 1 ? "" : "es"}, scores and odds updating.` };
  });

  // Backups: the server's nightly backup scripts record when they last finished (settings lastBackupAt / lastOffsiteAt).
  await step("Database backup", async () => {
    const [b, o] = await Promise.all([get<{ value: string }>("settings", "lastBackupAt").catch(() => null), get<{ value: string }>("settings", "lastOffsiteAt").catch(() => null)]);
    const hours = (x: { value: string } | null) => (x ? (now - Date.parse(x.value)) / 3_600_000 : Infinity);
    const hb = hours(b), ho = hours(o);
    const problems = [
      hb > 30 ? (b ? `The nightly database backup last finished ${Math.round(hb)} hours ago.` : "No nightly database backup has been recorded yet.") : null,
      ho > 30 ? (o ? `The off-site copy to Telegram last went ${Math.round(ho)} hours ago.` : "No off-site copy to Telegram has been recorded yet.") : null,
    ].filter(Boolean);
    if (problems.length) return { state: "warn", detail: `${problems.join(" ")} Check /var/log/wealthora-db-backup.log on the server.` };
    return { state: "ok", detail: `Backed up ${Math.round(hb)}h ago, copy sent to Telegram ${Math.round(ho)}h ago.` };
  });

  // The runner's background jobs (tips posts, re-check, engine, prizes, reminders…): one line, failures named.
  const afterFailed = await jobs(rules.after);
  const total = (rules.before?.length ?? 0) + (rules.after?.length ?? 0);
  if (total) {
    const failed = [...beforeFailed, ...afterFailed];
    items.push(failed.length
      ? { check: "Background jobs", state: "error", detail: `${failed.length} of ${total} failed and will be retried on the next run: ${failed.join("; ").slice(0, 600)}` }
      : { check: "Background jobs", state: "ok", detail: `All ${total} ran: ${[...(rules.before ?? []), ...(rules.after ?? [])].map((t) => t.name).join(", ")}.` });
  }

  const run: RepairRun = {
    id: newId(), at: nowIso(), ms: Date.now() - t0, items,
    fixed: items.filter((i) => i.state === "fixed").length, warnings: items.filter((i) => i.state === "warn").length, errors: items.filter((i) => i.state === "error").length,
  };
  await transact([op.create("repair_runs", run.id, { at: run.at, ms: run.ms, items: JSON.stringify(items), fixed: run.fixed, warnings: run.warnings, errors: run.errors })]).catch(() => {});
  return run;
}

export async function repairHistory(limit = 12): Promise<RepairRun[]> {
  const { rows } = await list<{ at: string; ms: number; items: string; fixed: number; warnings: number; errors: number }>("repair_runs", [Q.desc("at"), Q.limit(limit)]);
  return rows.map((r) => ({ id: r.$id, at: r.at, ms: r.ms, items: JSON.parse(r.items) as RepairItem[], fixed: r.fixed, warnings: r.warnings, errors: r.errors }));
}

/**
 * Claim the right to run (at most once per `everyMs` across all servers): one atomic update of a settings row, so two servers
 * never run at the same time. Returns false when a run happened recently.
 */
export async function claimRun(everyMs: number, now = Date.now()): Promise<boolean> {
  const cutoff = new Date(now - everyMs).toISOString();
  await sql(`INSERT INTO ${tableName("settings")} (id, value, updated_by, updated_at) VALUES ('autoRepairAt', $1, NULL, $2) ON CONFLICT (id) DO NOTHING`, [cutoff, new Date(now).toISOString()]);
  const r = await sql(`UPDATE ${tableName("settings")} SET value = $1, updated_at = $2 WHERE id = 'autoRepairAt' AND value <= $3`, [new Date(now).toISOString(), new Date(now).toISOString(), cutoff]);
  return (r.rowCount ?? 0) > 0;
}
