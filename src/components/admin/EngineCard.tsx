import { Card, CardTitle } from "@/components/ui/Card";
import { engineBacktest, engineClv, engineDisagreements, engineModes, engineRecord, engineTuning, historyCoverage, xgCoverage, xgEdgeReport, VALUE_EDGE, XG_EDGE } from "@/server/engine";
import { EngineControls } from "@/components/admin/EngineControls";
import { formatDateTime } from "@/lib/format";

const pc = (x: number | null | undefined) => (x == null ? "–" : `${(x * 100).toFixed(1)}%`);
/** Closing-line value is a percentage around zero, so it always shows its sign. */
const signed = (x: number | null | undefined) => (x == null ? "–" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(2)}%`);
const MARKET_NAMES: Record<string, string> = { "1x2:home": "Home win", "1x2:draw": "Draw", "1x2:away": "Away win", "ou25:over": "Over 2.5 goals" };

/** Admin → Developer API: what the prediction engine knows and how accurate it is (backtest and live). */
export async function EngineCard() {
  const [cov, bt, live, tune, modes, gaps, xgc, xge, clv] = await Promise.all([
    historyCoverage().catch(() => null), engineBacktest().catch(() => null), engineRecord(90).catch(() => null), engineTuning().catch(() => null),
    engineModes().catch(() => ({ value: "auto", weight: "auto" })), engineDisagreements(8, 8).catch(() => []),
    xgCoverage().catch(() => null), xgEdgeReport().catch(() => null), engineClv(90).catch(() => null),
  ]);
  const rows: [string, { matches: number; logLoss: number; brier: number; hitRate: number } | null | undefined][] = [
    ["Published (blend)", live?.blend],
    ["Bookmakers", live?.market],
    ["Our model alone", live?.model],
  ];
  return (
    <Card className="flex flex-col gap-4 p-5">
      <CardTitle>Prediction engine</CardTitle>
      <p className="m-0 text-sm text-body">
        Our team-strength model (from {cov ? cov.leagues.reduce((s, l) => s + l.matches, 0).toLocaleString("en-US") : "–"} past results) blended {Math.round((tune?.weight ?? 0) * 100)}% with the
        bookmakers&apos; prices. It also uses each team&apos;s own home advantage, recent form and days of rest, and a second set of ratings fitted on expected
        goals (xG) instead of scores, given {Math.round((tune?.xgWeight ?? 0) * 100)}% of our own forecast. Value pick = the blend rates an outcome at least{" "}
        {Math.round(VALUE_EDGE * 100)}% above its price. AI Tips, match pages and the API all use it. Value picks are {tune?.value ? "ON" : "off"}. {tune?.note}
      </p>
      <EngineControls value={modes.value} weight={modes.weight} />
      {bt && (
        <div className="flex flex-col gap-2">
          <strong className="text-sm">Backtest: {bt.matches.toLocaleString("en-US")} past matches, each predicted only from earlier games</strong>
          <p className="m-0 text-sm">
            Right result {pc(bt.hitRate)} (league averages {pc(bt.baseHitRate)}) · log loss {bt.logLoss.toFixed(4)} vs {bt.baseLogLoss.toFixed(4)} · Brier {bt.brier.toFixed(4)} vs{" "}
            {bt.baseBrier.toFixed(4)}
          </p>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-1 p-0 text-xs text-muted">
            {bt.leagues.map((l) => (
              <li key={l.name}>
                {l.name}: {pc(l.hitRate)} right · log loss {l.logLoss.toFixed(3)} (base {l.baseLogLoss.toFixed(3)}) · {l.matches} matches
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <strong className="text-sm">Live record, last 90 days ({live?.matches ?? 0} graded matches)</strong>
        {live && live.matches ? (
          <>
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="font-semibold">Forecast</th>
                  <th className="font-semibold">Right result</th>
                  <th className="font-semibold">Log loss</th>
                  <th className="font-semibold">Brier</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([name, a]) => (
                  <tr key={name}>
                    <td>{name}</td>
                    <td>{a ? pc(a.hitRate) : "–"}</td>
                    <td>{a ? a.logLoss.toFixed(4) : "–"}</td>
                    <td>{a ? a.brier.toFixed(4) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="m-0 text-xs text-muted">
              Value picks: {live.value.picks} · won {live.value.won} · profit at 1 unit each {live.value.profitUnits >= 0 ? "+" : ""}
              {live.value.profitUnits.toFixed(2)} units{live.value.roi !== null ? ` (${live.value.roi >= 0 ? "+" : ""}${pc(live.value.roi)} return)` : ""}. A lower log loss than the
              bookmakers would mean a real edge; it takes hundreds of matches to judge.
            </p>
          </>
        ) : (
          <p className="m-0 text-sm text-muted">Predictions are stored before each match and graded after, so this fills up as matches finish.</p>
        )}
      </div>
      {/* Each market is graded on its own, so a good result average cannot hide a weak goals market. */}
      {live && live.markets.length > 0 && (
        <div className="flex flex-col gap-2">
          <strong className="text-sm">Each market on its own (last 90 days)</strong>
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="font-semibold">Market</th>
                <th className="font-semibold">Calls</th>
                <th className="font-semibold">Hit rate</th>
                <th className="font-semibold">Log loss</th>
                <th className="font-semibold">Worst calibration gap</th>
              </tr>
            </thead>
            <tbody>
              {live.markets.map((m) => (
                <tr key={m.key}>
                  <td>{MARKET_NAMES[m.key] ?? m.key}</td>
                  <td>{m.matches}</td>
                  <td>{pc(m.hitRate)}</td>
                  <td>{m.logLoss?.toFixed(4) ?? "–"}</td>
                  <td title="The biggest difference between the chance we published and how often it happened, in any probability band.">
                    {m.calibration.samples ? `${(m.calibration.maxGap * 100).toFixed(1)} pts` : "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="m-0 text-xs text-muted">
            {live.calibration.samples
              ? `Across ${live.calibration.samples.toLocaleString("en-US")} result calls the worst band was ${(live.calibration.maxGap * 100).toFixed(1)} points from its published chance (Brier ${live.calibration.brier.toFixed(4)}). A small gap means the percentages we show mean what they say.`
              : "Calibration is measured as result calls are graded."}
          </p>
        </div>
      )}

      {/* Per-league accuracy, so a weak league is spotted rather than averaged away. */}
      {live && live.leagues.length > 0 && (
        <div className="flex flex-col gap-1">
          <strong className="text-sm">By league (last 90 days)</strong>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-1 p-0 text-xs text-muted">
            {live.leagues.map((l) => (
              <li key={l.name}>
                {l.name}: {pc(l.hitRate)} right · log loss {l.logLoss?.toFixed(3) ?? "–"} · {l.matches} matches
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Where the model disagrees with the market: the only matches where its share of the blend can change much. */}
      {gaps.length > 0 && (
        <div className="flex flex-col gap-1">
          <strong className="text-sm">Where our model disagrees with the bookmakers</strong>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs text-muted">
            {gaps.map((g) => (
              <li key={g.id}>
                {g.home} v {g.away} ({g.league}): model is {g.gapPoints > 0 ? "higher" : "lower"} on {g.side === "home" ? "a home win" : g.side === "away" ? "an away win" : "a draw"} by{" "}
                {Math.abs(g.gapPoints).toFixed(1)} points · {formatDateTime(g.starts_at)}
              </li>
            ))}
          </ul>
          <p className="m-0 text-xs text-muted">These are the only matches where the model can move a published chance. A gap is not an edge on its own.</p>
        </div>
      )}

      {/* Closing-line value: the only honest test of an edge that works on a small sample. */}
      <div className="flex flex-col gap-2">
        <strong className="text-sm">Closing-line value, last 90 days ({clv?.picks ?? 0} picks with both prices)</strong>
        {clv && clv.picks ? (
          <>
            <p className="m-0 text-sm">
              Average CLV <strong className={clv.clv != null && clv.clv > 0 ? "text-success" : "text-danger"}>{signed(clv.clv)}</strong> · beat the closing line on {clv.beat} of{" "}
              {clv.picks} ({pc(clv.beat / clv.picks)}) · those picks returned {signed(clv.roi)} at 1 unit each.
            </p>
            <p className="m-0 text-xs text-muted">
              This compares the price each pick was taken at with the price just before kick-off. Positive CLV means the market moved our way after we picked, which is the
              standard sign of a real edge — and it needs far fewer matches than profit does to be believable. A positive CLV with a poor return is bad luck; a negative one means
              we are picking outcomes the market already agrees will shorten.
            </p>
          </>
        ) : (
          <p className="m-0 text-sm text-muted">
            CLV needs the price when a pick was stored and again just before kick-off, so it fills up from the next fixtures onward. It is the fairest measure we have: profit
            over a few hundred bets is mostly luck, whereas beating the closing line is not.
          </p>
        )}
      </div>

      {/* The xG twin: a second set of ratings from shot quality, gated on the same evidence as everything else. */}
      <div className="flex flex-col gap-2">
        <strong className="text-sm">Expected goals (xG) model</strong>
        <p className="m-0 text-sm text-body">
          A second set of team ratings fitted on shot quality instead of scores, so a lucky finish fools it less than the goals model. It is given{" "}
          {Math.round((tune?.xgWeight ?? 0) * 100)}% of our own forecast. {tune?.xgWeight ? "The graded record shows it is clearly better, so it has a share." : "It earns a share only when it beats the goals model by a clear margin on matches we already know the answer to; until then it stays at 0%."}
        </p>
        {xge && xge.tested > 0 && (
          <p className="m-0 text-xs text-muted">
            On {xge.tested} matches where the two models clearly disagreed (over {XG_EDGE.toFixed(3)} log loss apart), xG was better on {xge.xgWins} and goals on{" "}
            {xge.goalsWins}. A share needs xG clearly ahead on at least 100 such matches.
          </p>
        )}
        {xgc && (
          <p className="m-0 text-xs text-muted">
            History with xG: {xgc.leagues.map((l) => `${l.name} ${l.withXg}/${l.total}`).join(" · ")}
            {xgc.at ? ` · checked ${formatDateTime(xgc.at)}` : " · not fetched yet (one league per run)"}
          </p>
        )}
      </div>

      {cov && (
        <p className="m-0 text-xs text-muted">
          History: {cov.leagues.map((l) => `${l.name} ${l.matches}`).join(" · ")}
          {cov.at ? ` · checked ${formatDateTime(cov.at)}` : ""}
          {cov.error ? ` · last error: ${cov.error}` : ""}
        </p>
      )}
    </Card>
  );
}
