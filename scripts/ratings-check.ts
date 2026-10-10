/**
 * Ratings check: exercises the model maths in src/lib/ratings.ts and the preview text, without a database.
 *   node scripts/ratings-check.ts
 * It prints PASS / FAIL per check and exits non-zero if any fail, so it can run in CI.
 */
import { writeFileSync } from "node:fs";
import { backtest, calibrate, expectedGoals, fitLeague, fullMarkets, marketChances, restDays, teamConfidence, type PastMatch } from "../src/lib/ratings.ts";
import { pickOptions, previewFacts, writePreview } from "../src/server/preview.ts";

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

finish();

