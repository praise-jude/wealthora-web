/**
 * Force a fresh engine measurement now, instead of waiting for the weekly tuner.
 *
 * tuneEngine normally skips recompute for 7 days; measureXgEdge skips for a day. `force` runs both now. The xG half
 * (measureXgEdge) is the part the xG backfill feeds: it walk-forward-tests the xG model against the goals model on
 * stored history and only gives xG a share (XG_SHARE) where it is clearly better on 100+ disagreements — otherwise 0.
 * Safe to run: it writes only the engineTune / engineXgEdge settings the weekly tuner writes anyway.
 *   npm run db:measure-engine
 */
import "./load-env.ts";
import { remove } from "../src/server/appwrite.ts";
import { tuneEngine, xgEdgeReport, XG_EDGE } from "../src/server/engine.ts";

// measureXgEdge caches its result for a day and tuneEngine calls it without force, so a stale engineXgEdge row would
// make a "forced" run return the old number. Drop it first so the walk-forward xG test actually recomputes.
await remove("settings", "engineXgEdge").catch(() => {});

console.log("Measuring engine (forced)… this fits models per week per league, so it can take a minute.");
const tuning = await tuneEngine(Date.now(), true);
console.log("\n=== engineTune ===");
console.log(`  weight (model share):     ${Math.round(tuning.weight * 100)}%`);
console.log(`  value picks published:    ${tuning.value}`);
console.log(`  xgWeight (xG share):      ${Math.round(tuning.xgWeight * 100)}%`);
console.log(`  graded matches / picks:   ${tuning.matches} / ${tuning.picks}`);
console.log(`  note:                     ${tuning.note}`);

const xg = await xgEdgeReport();
console.log("\n=== xG edge (walk-forward, needs 100+ disagreements, xG must beat goals by >25%) ===");
if (!xg) console.log("  no xG measurement recorded");
else {
  console.log(`  disagreements tested:     ${xg.tested}`);
  console.log(`  xG model better on:       ${xg.xgWins}`);
  console.log(`  goals model better on:    ${xg.goalsWins}`);
  console.log(`  granted xG share:         ${Math.round(xg.weight * 100)}%  (edge bar: ${XG_EDGE} log-loss)`);
  if (xg.tested < 100) console.log(`  -> not enough disagreements yet (${xg.tested}/100): xG share stays 0%.`);
  else if (xg.weight === 0) console.log("  -> xG model is not clearly better: xG share stays 0%.");
  else console.log(`  -> xG model earned a ${Math.round(xg.weight * 100)}% share of the forecast.`);
}
