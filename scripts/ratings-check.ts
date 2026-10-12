/**
 * Ratings check: exercises the model maths in src/lib/ratings.ts and the preview text, without a database.
 *   node scripts/ratings-check.ts
 * It prints PASS / FAIL per check and exits non-zero if any fail, so it can run in CI.
 */
import { writeFileSync } from "node:fs";
import { backtest, calibrate, expectedGoals, fitLeague, fullMarkets, marketChances, restDays, teamConfidence, type PastMatch } from "../src/lib/ratings.ts";
import { pickOptions, previewFacts, writePreview } from "../src/server/preview.ts";
import { XG_MIN_MATCHES, blendModels, compareForecasts, fitXgLeague, pickBestModel, xgHistory } from "../src/server/xgmodel.ts";
import { XG_LEAGUES, matchXg, type XgMatch } from "../src/server/xgfeed.ts";

let fails = 0;
// Lines are collected and written to a file as well as the console: this runs headless, where stdout may not be a terminal.
const lines: string[] = [];
// Writing to stdout can fail when it is redirected or closed (EPIPE), which must never turn a passing run into a crash, so every
// write is guarded. The results file is the reliable record; the console output is a convenience.
const say = (line: string) => {
  lines.push(line);
  try {
    console.log(line);
  } catch {}
};
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) fails++;
  say(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const finish = () => {
  say(`\n${fails ? `${fails} CHECK(S) FAILED` : "All checks passed"}.`);
  const out = process.argv[2];
  if (out) writeFileSync(out, lines.join("\n") + "\n");
  // exitCode rather than exit(), so the file write and any pending output are never cut short.
  process.exitCode = fails ? 1 : 0;
};

/** A deterministic round-robin league with a real home advantage, so the checks have known structure. */
function league(nTeams = 12, matchesPerPair = 3): PastMatch[] {
  const teams = Array.from({ length: nTeams }, (_, i) => `Team ${String.fromCharCode(65 + i)}`);
  const out: PastMatch[] = [];
  let at = Date.UTC(2023, 7, 1);
  for (let rep = 0; rep < matchesPerPair; rep++)
    for (const h of teams)
      for (const a of teams) {
        if (h === a) continue;
        // Stronger teams (earlier letters) score more; the home side gets a genuine boost.
        const hs = (teams.length - teams.indexOf(h)) / teams.length;
        const as = (teams.length - teams.indexOf(a)) / teams.length;
        const hg = Math.max(0, Math.round(1.35 * hs + 0.35 + pseudo(h, a, rep)));
        const ag = Math.max(0, Math.round(1.15 * as + pseudo(a, h, rep)));
        out.push({ home: h, away: a, hg, ag, at });
        at += 6 * 3_600_000;
      }
  return out;
}
const pseudo = (a: string, b: string, k: number) => ((a.charCodeAt(4) * 7 + b.charCodeAt(4) * 3 + k * 11) % 5) / 10 - 0.2;

const ms = league();
const model = fitLeague(ms, Date.UTC(2026, 0, 1))!;

// ---------- fitting ----------
check("fits a league from enough matches", model !== null && model.matches > 300, `${model?.matches} matches`);
check("ratings are normalised (average attack ≈ 1)", Math.abs([...model.teams.values()].reduce((s, t) => s + t.att, 0) / model.teams.size - 1) < 0.01);
check("every team has a home advantage, form and last-played date", [...model.teams.values()].every((t) => t.hadv > 0 && t.form.att > 0 && t.form.def > 0 && Number.isFinite(t.last)));
const hadvs = [...model.teams.values()].map((t) => t.hadv);
check("home advantage stays inside its clamp", Math.min(...hadvs) >= 0.77 - 1e-9 && Math.max(...hadvs) <= 1.3 + 1e-9, `range ${Math.min(...hadvs).toFixed(3)}–${Math.max(...hadvs).toFixed(3)}`);
const forms = [...model.teams.values()].flatMap((t) => [t.form.att, t.form.def]);
check("form stays inside its clamp", Math.min(...forms) >= 0.82 - 1e-9 && Math.max(...forms) <= 1.22 + 1e-9, `range ${Math.min(...forms).toFixed(3)}–${Math.max(...forms).toFixed(3)}`);
check("a strong team is rated above a weak one", model.teams.get("Team A")!.att > model.teams.get("Team L")!.att, `${model.teams.get("Team A")!.att.toFixed(2)} vs ${model.teams.get("Team L")!.att.toFixed(2)}`);
check("a strong team defends better than a weak one", model.teams.get("Team A")!.def < model.teams.get("Team L")!.def);

// ---------- expected goals ----------
const base = expectedGoals(model, "Team A", "Team L")!;
check("expected goals are positive and finite", base.lh > 0 && base.la > 0 && Number.isFinite(base.lh) && Number.isFinite(base.la), `${base.lh.toFixed(2)}–${base.la.toFixed(2)}`);
check("unknown team returns null", expectedGoals(model, "Team A", "Not A Team") === null);
const tired = expectedGoals(model, "Team A", "Team L", { home: 2, away: 10 })!;
check("a short turnaround lowers that side's expected goals", tired.lh < base.lh && tired.la === base.la, `${tired.lh.toFixed(2)} vs ${base.lh.toFixed(2)} (away rested)`);
const rested = expectedGoals(model, "Team A", "Team L", { home: 10, away: 10 })!;
check("plenty of rest changes nothing", Math.abs(rested.lh - base.lh) < 1e-9);
check("home advantage applies: the same pair scores more at home", expectedGoals(model, "Team A", "Team L")!.lh > expectedGoals(model, "Team L", "Team A")!.la);
check("confidence rises with history", teamConfidence(model, "Team A", "Team L") === 1 && teamConfidence(model, "Team A", "Nope") === 0);
const rest = restDays(model, "Team A", "Team L", Date.UTC(2026, 0, 1));
check("rest days are non-negative when known", rest.home === null || (rest.home >= 0 && rest.away! >= 0), `${rest.home} / ${rest.away}`);

// ---------- markets ----------
const one = marketChances({ lh: 1.5, la: 1.1 });
check("1X2 chances sum to 1", Math.abs(one.home + one.draw + one.away - 1) < 1e-6);
const fm = fullMarkets({ lh: 1.5, la: 1.1 });
check("fullMarkets result sums to 1", Math.abs(fm.result.home + fm.result.draw + fm.result.away - 1) < 1e-6);
check("double chance is above the plain result and covers two outcomes", fm.doubleChance["1x"] > fm.result.home && fm.doubleChance["1x"] < 1, `${(fm.doubleChance["1x"] * 100).toFixed(1)}% vs home ${(fm.result.home * 100).toFixed(1)}%`);
check("each double chance is the sum of its two outcomes", Math.abs(fm.doubleChance["1x"] - (fm.result.home + fm.result.draw)) < 1e-9 && Math.abs(fm.doubleChance["12"] - (fm.result.home + fm.result.away)) < 1e-9);
check("draw no bet is above the plain result", fm.drawNoBet.home > fm.result.home && fm.drawNoBet.away > fm.result.away);
check("draw no bet sums to 1", Math.abs(fm.drawNoBet.home + fm.drawNoBet.away - 1) < 1e-6);
check("btts sums to 1", Math.abs(fm.btts.yes + fm.btts.no - 1) < 1e-6);
check("goals lines are ordered", fm.totals.over15 > fm.totals.over25 && fm.totals.over25 > fm.totals.over35);
check("under is the complement of over", Math.abs(fm.totals.over25 + fm.totals.under25 - 1) < 1e-6);
check("team totals are sensible", fm.teamTotals.homeOver05 > fm.teamTotals.homeOver15 && fm.teamTotals.awayOver05 > 0 && fm.teamTotals.awayOver05 < 1);
check("clean sheet and win to nil are ordered", fm.winToNil.home <= fm.cleanSheet.home && fm.winToNil.home >= 0);
check("correct scores are ranked", fm.correctScore.every((s, i, a) => i === 0 || a[i - 1]!.chance >= s.chance));
check("fullMarkets agrees with marketChances on the result", Math.abs(fm.result.home - one.home) < 1e-9 && Math.abs(fm.result.draw - one.draw) < 1e-9);

// ---------- calibration ----------
const even = Array.from({ length: 100 }, (_, i) => ({ p: (i + 1) / 101, won: i % 2 === 0 }));
check("calibration counts every usable sample", calibrate(even).samples === 100);
check("calibration returns the requested number of bins", calibrate(even, 5).bins.length === 5);
check("calibration ignores samples outside 0–1", calibrate([{ p: 0, won: true }, { p: 1, won: true }, { p: 0.5, won: true }]).samples === 1);
const ideal = Array.from({ length: 400 }, () => ({ p: 0.7, won: Math.random() < 0.7 }));
check("a calibrated forecast has a small worst gap", calibrate(ideal).maxGap < 0.15, `gap ${(calibrate(ideal).maxGap * 100).toFixed(1)} pts`);
const overconfident = Array.from({ length: 200 }, () => ({ p: 0.95, won: Math.random() < 0.6 }));
check("an over-confident forecast shows a large gap", calibrate(overconfident).maxGap > 0.2, `gap ${(calibrate(overconfident).maxGap * 100).toFixed(1)} pts`);
check("empty input is safe", calibrate([]).samples === 0 && calibrate([]).maxGap === 0 && calibrate([]).brier === 0);

// ---------- backtest still works ----------
const bt = backtest(ms, Date.UTC(2023, 8, 15));
check("walk-forward backtest runs", bt.matches > 0, `${bt.matches} matches`);
check("backtest scores are finite and positive", bt.logLoss > 0 && bt.brier > 0 && bt.baseLogLoss > 0 && Number.isFinite(bt.logLoss));
check("backtest hit rate is a probability", bt.hitRate >= 0 && bt.hitRate <= 1, `${(bt.hitRate * 100).toFixed(1)}%`);
check("backtest compares against the base rates", bt.baseHitRate >= 0 && bt.baseHitRate <= 1);

// ---------- preview text ----------
const facts = previewFacts({ lh: 1.6, la: 0.9 }, model, "Team A", "Team L", Date.UTC(2026, 0, 1));
const text = writePreview(facts, "Team A", "Team L").join(" ");
check("preview mentions the teams and a chance", text.includes("Team A") && /\d+%/.test(text));
check("preview carries a confidence label", ["high", "medium", "low"].includes(facts.confidenceLabel));
check("preview never promises a result", !/\b(sure win|guaranteed|banker|lock|certain)\b/i.test(text));
check("preview says it is a prediction", /prediction, not a promise/i.test(text));
const opts = pickOptions(facts, "Team A", "Team L");
check("pick options are ranked best first", opts.every((o, i, a) => i === 0 || a[i - 1]!.chance >= o.chance));
check("pick options all have a label and a chance", opts.every((o) => o.label.length > 0 && o.chance > 0 && o.chance < 1));
check("preview works with no model (visitors, uncovered leagues)", writePreview(previewFacts({ lh: 1.2, la: 1.2 }), "A", "B").length > 0);

// ---------- the xG model ----------
// The same round-robin, but with xG that differs from the scoreline: a strong side that finishes badly. This is the case the xG
// model exists for, so the checks use it rather than xG equal to goals.
const xgRows = ms.map((m, i) => {
  // The stronger side (earlier in the alphabet) creates far more than it scores above, which is the case the xG model is for.
  // xgh / xga are stored in thousandths, exactly as syncXgHistory writes them (Math.round(xG * 1000)); xgHistory divides
  // by 1000 when reading, so the fixtures must be in the same thousandths scale as the real database.
  const homeStrong = m.home < m.away;
  const k = (v: number) => Math.round(v * 1000);
  return {
    home: m.home, away: m.away, hg: m.hg, ag: m.ag,
    xgh: k(Math.max(0.05, (homeStrong ? 2.1 : 0.7) + ((i % 7) / 10 - 0.3))),
    xga: k(Math.max(0.05, (homeStrong ? 0.7 : 2.1) + ((i % 5) / 10 - 0.2))),
    at: new Date(m.at),
  };
});
const xgPast = xgHistory(xgRows);
check("xgHistory keeps only matches with xG", xgPast.length === xgRows.length);
check("xgHistory is sorted oldest first", xgPast.every((m, i, a) => i === 0 || a[i - 1]!.at <= m.at));
check("xgHistory drops matches without xG", xgHistory([...xgRows.slice(0, 5), { ...xgRows[5]!, xgh: null, xga: null }]).length === 5);

const xgModel = fitXgLeague(xgPast, Date.UTC(2026, 0, 1));
check("the xG model fits where there is enough history", xgModel !== null, `${xgPast.length} matches`);
check("the xG model needs its minimum before it says anything", fitXgLeague(xgPast.slice(0, XG_MIN_MATCHES - 1), Date.UTC(2026, 0, 1)) === null);
if (xgModel) {
  check("the xG model's ratings are normalised", Math.abs([...xgModel.teams.values()].reduce((s, t) => s + t.att, 0) / xgModel.teams.size - 1) < 0.02);
  check("the xG model rates a strong side above a weak one", xgModel.teams.get("Team A")!.att > xgModel.teams.get("Team L")!.att);
  const xgG = expectedGoals(xgModel, "Team A", "Team L")!;
  check("the xG model's expected goals are sane", xgG.lh > xgG.la && xgG.lh > 0, `${xgG.lh.toFixed(2)}–${xgG.la.toFixed(2)}`);
  // The point of the whole exercise: xG sees the strong side more clearly than the noisy scoreline did.
  const goalsG = expectedGoals(model, "Team A", "Team L")!;
  check("xG separates the teams more sharply than goals", xgG.lh - xgG.la > goalsG.lh - goalsG.la, `xG ${(xgG.lh - xgG.la).toFixed(2)} vs goals ${(goalsG.lh - goalsG.la).toFixed(2)}`);
}

check("blending falls back to either model alone", blendModels(null, xgModel && { lh: 1.5, la: 1 }, 0.5)?.lh === 1.5 && blendModels({ lh: 1.5, la: 1 }, null, 0.5)?.lh === 1.5);
const both = blendModels({ lh: 1.5, la: 1 }, { lh: 2.5, la: 1 }, 0.5);
check("blending sits between the two models", both!.lh > 1.5 && both!.lh < 2.5, `${both!.lh.toFixed(2)}`);
check("blending at weight 0 is the goals model unchanged", blendModels({ lh: 1.5, la: 1 }, { lh: 9, la: 9 }, 0)!.lh === 1.5);
check("blending with neither model is null", blendModels(null, null, 0.5) === null);
const three = compareForecasts({ lh: 1.5, la: 1.1 }, { lh: 1.4, la: 1 }, { lh: 1.6, la: 0.9 });
check("compareForecasts returns all three views", three.market !== null && three.goals !== null && three.xg !== null);
check("compareForecasts handles a missing xG model", compareForecasts({ lh: 1.5, la: 1.1 }, { lh: 1.4, la: 1 }, null).xg === null);

// The tuner's test: on matches where the models genuinely differ, who was right? Built so xG is clearly best overall.
const graded = Array.from({ length: 300 }, (_, i) => {
  const xgBetter = i % 10 < 7;
  return {
    result: "home" as const,
    market: { home: 0.5, draw: 0.3, away: 0.2 },
    goals: { home: xgBetter ? 0.55 : 0.6, draw: 0.25, away: 0.2 },
    xg: { home: xgBetter ? 0.7 : 0.4, draw: xgBetter ? 0.2 : 0.3, away: 0.1 },
  };
});
const best = pickBestModel(graded);
check("the tuner names the better model when one is clearly better", best.winner === "xg", `winner ${best.winner}, margin ${best.margin?.toFixed(4)}`);
check("the tuner reports a positive margin for the winner", (best.margin ?? 0) > 0);
check("the tuner counts each model's matches", best.matches === 300);
// And the other way round: when the goals model is clearly better, it must win, so this isn't hard-wired to xG.
const goalsBest = Array.from({ length: 300 }, (_, i) => {
  const goalsBetter = i % 10 < 7;
  return {
    result: "home" as const,
    market: { home: 0.5, draw: 0.3, away: 0.2 },
    goals: { home: goalsBetter ? 0.7 : 0.4, draw: goalsBetter ? 0.2 : 0.3, away: 0.1 },
    xg: { home: goalsBetter ? 0.55 : 0.6, draw: 0.25, away: 0.2 },
  };
});
check("the tuner also names the goals model when it is better", pickBestModel(goalsBest).winner === "goals");
check("the tuner abstains without enough matches", pickBestModel(graded.slice(0, XG_MIN_MATCHES - 1)).winner === null);
check("the tuner abstains when the models agree", pickBestModel(Array.from({ length: 300 }, () => ({ result: "home" as const, goals: { home: 0.5, draw: 0.3, away: 0.2 }, xg: { home: 0.5, draw: 0.3, away: 0.2 } }))).winner === null);

// ---------- matching xG back to our stored matches ----------
const feed: XgMatch[] = [
  { home: "Arsenal", away: "Chelsea", at: Date.UTC(2024, 0, 15, 20, 0), xgHome: 2.1, xgAway: 0.8, goalsHome: 2, goalsAway: 1 },
  { home: "Liverpool", away: "Everton", at: Date.UTC(2024, 0, 16, 19, 30), xgHome: 1.7, xgAway: 0.9, goalsHome: 1, goalsAway: 0 },
];
check("xG matches on names and date", matchXg({ home: "Arsenal", away: "Chelsea", at: Date.UTC(2024, 0, 15, 20, 0) }, feed)?.xgHome === 2.1);
check("xG tolerates a small kick-off difference", matchXg({ home: "Arsenal", away: "Chelsea", at: Date.UTC(2024, 0, 16, 1, 0) }, feed)?.xgHome === 2.1);
check("xG is refused for a far-off date", matchXg({ home: "Arsenal", away: "Chelsea", at: Date.UTC(2024, 1, 15, 20, 0) }, feed) === null);
check("xG is refused when no team matches", matchXg({ home: "Real Madrid", away: "Barcelona", at: Date.UTC(2024, 0, 15, 20, 0) }, feed) === null);
check("xG keeps the sides the right way round", matchXg({ home: "Arsenal", away: "Chelsea", at: Date.UTC(2024, 0, 15, 20, 0) }, feed)?.xgAway === 0.8);
check("xG is refused when two matches tie", matchXg({ home: "Arsenal", away: "Chelsea", at: Date.UTC(2024, 0, 15, 20, 0) }, [feed[0]!, feed[0]!]) === null);
check("the xG source covers the big five", ["PL", "PD", "BL1", "SA", "FL1"].every((c) => XG_LEAGUES[c]));
check("the xG source only names real league slugs", Object.values(XG_LEAGUES).every((s) => /^[A-Za-z][A-Za-z0-9_]*$/.test(s)));

finish();

