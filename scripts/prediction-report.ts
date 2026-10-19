/**
 * Read-only prediction report: how the engine and the AI Tips are really doing. Writes nothing.
 *   npm run check:predictions
 */
import "./load-env.ts";
import { get, listAll, Q } from "../src/server/appwrite.ts";
import { engineClv, engineModes, engineRecord, engineTuning } from "../src/server/engine.ts";
import { tipsClv, tipsRecord } from "../src/server/aitips.ts";

const pc = (x: number | null | undefined) => (x == null ? "–" : `${(x * 100).toFixed(1)}%`);
const f3 = (x: number | null | undefined) => (x == null ? "–" : x.toFixed(3));

for (const days of [30, 90]) {
  const r = await engineRecord(days);
  console.log(`\n=== Engine, last ${days} days: ${r.matches} graded matches ===`);
  console.log("                 hit rate   log loss (lower = better)   brier");
  for (const [name, a] of [["Bookmakers", r.market], ["Our model", r.model], ["Published (blend)", r.blend]] as const)
    console.log(`  ${name.padEnd(18)} ${pc(a?.hitRate).padStart(7)}   ${f3(a?.logLoss).padStart(8)}   (${a?.matches ?? 0} matches)   ${f3(a?.brier)}`);
  console.log(`  Value picks: ${r.value.picks} picks, ${r.value.won} won, ${r.value.profitUnits.toFixed(2)} units, ROI ${pc(r.value.roi)}`);
  if (days === 90) {
    console.log("  By market (published):");
    for (const m of r.markets) console.log(`    ${m.key.padEnd(10)} ${String(m.matches).padStart(4)} calls · hit ${pc(m.hitRate)} · log loss ${f3(m.logLoss)}`);
    console.log("  By league (20+ matches):");
    for (const l of r.leagues) console.log(`    ${l.name.padEnd(24)} ${String(l.matches).padStart(4)} · favourite right ${pc(l.hitRate)} · log loss ${f3(l.logLoss)}`);
    if (r.calibration) console.log("  Calibration (said vs happened):", JSON.stringify(r.calibration).slice(0, 400));
  }
}
// Would a calibration curve (sharpening or softening the published chances, p^k renormalised) predict better? Fitted with
// leave-one-out, so each match is scored by a curve that never saw it. Only worth switching on when this gain is clearly
// positive on a few hundred matches; on 128 matches (17 Oct 2026) it was negative, i.e. the favourite/long-shot pattern was noise.
{
  const rows = (await listAll<{ m_home: number; m_draw: number; m_away: number; result: string | null }>("engine_preds", [Q.gt("starts_at", new Date(Date.now() - 365 * 86_400_000).toISOString()), Q.limit(10_000)]))
    .filter((r) => r.result && r.result !== "void");
  const data = rows.map((r) => { const t = r.m_home + r.m_draw + r.m_away; return { p: [r.m_home / t, r.m_draw / t, r.m_away / t], y: ["home", "draw", "away"].indexOf(r.result!) }; });
  const sharpen = (p: number[], k: number) => { const q = p.map((x) => x ** k); const s = q.reduce((a, b) => a + b, 0); return q.map((x) => x / s); };
  const ll = (set: typeof data, k: number) => set.reduce((a, d) => a - Math.log(Math.max(1e-6, sharpen(d.p, k)[d.y]!)), 0) / set.length;
  const fit = (set: typeof data) => { let best = 1, bl = ll(set, 1); for (let k = 0.7; k <= 1.8001; k += 0.02) { const l = ll(set, k); if (l < bl) { bl = l; best = k; } } return best; };
  if (data.length >= 30) {
    let base = 0, cv = 0;
    for (let i = 0; i < data.length; i++) { const k = fit(data.filter((_, j) => j !== i)); base += -Math.log(data[i]!.p[data[i]!.y]!); cv += -Math.log(sharpen(data[i]!.p, k)[data[i]!.y]!); }
    const gain = (base - cv) / data.length;
    console.log(`\n=== Calibration check (${data.length} graded matches, leave-one-out) ===`);
    console.log(`  best curve k=${fit(data).toFixed(2)} · log loss on unseen matches ${f3(base / data.length)} → ${f3(cv / data.length)} · ${gain > 0.002 && data.length >= 300 ? "WORTH SWITCHING ON" : gain > 0 ? "small gain, not enough evidence yet" : "no gain: keep the chances as they are"}`);
  }
}

const clv = await engineClv(90);
console.log(`\n=== Closing-line value (value picks, 90 days): ${clv.picks} picks ===`);
console.log(`  average CLV ${pc(clv.clv)} · beat the closing price ${clv.beat}/${clv.picks} · actual ROI ${pc(clv.roi)}`);

const t = await engineTuning();
const modes = await engineModes();
// The live calibration test: published (calibrated) chances against the bookmakers' on matches since the test began.
if (t.calSince) {
  const rows = (await listAll<{ m_home: number; m_draw: number; m_away: number; b_home: number; b_draw: number; b_away: number; result: string | null }>("engine_preds", [Q.gt("starts_at", t.calSince), Q.limit(10_000)]))
    .filter((r) => r.result && r.result !== "void");
  const ll = (h: number, d: number, a: number, y: string) => -Math.log(Math.max(1e-6, ({ home: h, draw: d, away: a } as Record<string, number>)[y]! / (h + d + a)));
  const m = rows.reduce((s, r) => s + ll(r.m_home, r.m_draw, r.m_away, r.result!), 0);
  const b = rows.reduce((s, r) => s + ll(r.b_home, r.b_draw, r.b_away, r.result!), 0);
  console.log(`\n=== Calibration test (live since ${t.calSince.slice(0, 10)}, k=${t.calK}) ===`);
  console.log(rows.length ? `  ${rows.length} graded matches · log loss: calibrated ${f3(b / rows.length)} vs bookmakers ${f3(m / rows.length)} · ${b < m ? "calibration is ahead" : "bookmakers are ahead"}` : "  no graded matches since the test began yet");
} else console.log("\n=== Calibration test: not running yet (it starts at the next weekly tuning) ===");
const tclv = await tipsClv(30);
console.log("\n=== Tips vs the later odds (re-checked before kick-off, 30 days) ===");
console.log(tclv.n && tclv.avg !== null
  ? `  ${tclv.n} tips re-checked: price moved our way on ${tclv.ahead}, against us on ${tclv.behind} · average move ${tclv.avg >= 0 ? "+" : ""}${tclv.avg.toFixed(1)} pts (positive = we picked before the price shortened)`
  : "  no re-checked tips yet");
console.log(`\n=== Engine settings ===`);
console.log(`  model share in use: ${Math.round(t.weight * 100)}% (admin mode: ${modes.weight}) · value picks: ${t.value} (mode ${modes.value}) · xG share ${Math.round(t.xgWeight * 100)}%`);
console.log(`  tuner note: ${t.note}`);
const bt = await get<{ value: string; updated_at: string }>("settings", "engineBacktest").catch(() => null);
if (bt) {
  const o = JSON.parse(bt.value) as { n: number; l: number; bl: number; h: number; bh: number };
  console.log(`  backtest (${bt.updated_at.slice(0, 10)}): ${o.n} matches · hit ${pc(o.h)} vs ${pc(o.bh)} baseline · log loss ${f3(o.l)} vs ${f3(o.bl)}`);
}
for (const d of [7, 30]) {
  const tr = await tipsRecord(d);
  console.log(`\n=== AI Tips, last ${d} days: ${tr.won} won / ${tr.lost} lost (${tr.rate ?? "–"}%) ===`);
  if (tr.money) console.log(`  N1,000 level stakes on ${tr.money.bets} priced tips: ${tr.money.profit >= 0 ? "+" : ""}N${tr.money.profit.toLocaleString("en-US")} (ROI ${pc(tr.money.roi)}), average odds ${tr.money.avgOdds.toFixed(2)}`);
}
process.exit(0);
