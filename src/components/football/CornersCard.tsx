import type { StatPrediction } from "@/server/corners";

const pct = (p: number) => `${Math.round(p * 100)}%`;

/** Expected corners and shots for a match, with the chance of each total-corners line and of which side wins more corners. */
export function CornersCard({ p, home, away }: { p: StatPrediction; home: string; away: string }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-lg font-extrabold">Corners &amp; shots prediction</h2>
        <span className="text-xs text-muted">Information only · from each team&apos;s last {p.games}+ league games</span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-sm">
        <span className="font-semibold">{home}</span>
        <span className="text-xs text-muted">expected</span>
        <span className="font-semibold">{away}</span>
        {[
          ["Corners", p.corners.home, p.corners.away],
          ["Shots", p.shots.home, p.shots.away],
          ["On target", p.onTarget.home, p.onTarget.away],
        ].map(([label, h, a]) => (
          <div key={label as string} className="contents">
            <strong className="text-lg tabular-nums">{(h as number).toFixed(1)}</strong>
            <span className="self-center text-xs text-muted">{label}</span>
            <strong className="text-lg tabular-nums">{(a as number).toFixed(1)}</strong>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-bold uppercase tracking-wide text-muted">Total corners (expected {p.corners.total.toFixed(1)})</span>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,120px),1fr))] gap-2">
          {p.corners.lines.filter((l) => l.line >= 7.5 && l.line <= 12.5).map((l) => (
            <div key={l.line} className="flex flex-col rounded-lg bg-field px-3 py-2 text-xs">
              <span className="font-bold">{l.line}</span>
              <span>Over {pct(l.over)} · Under {pct(1 - l.over)}</span>
            </div>
          ))}
        </div>
      </div>
      <p className="m-0 text-sm text-body">
        More corners: <strong>{home}</strong> {pct(p.corners.most.home)} · level {pct(p.corners.most.draw)} · <strong>{away}</strong> {pct(p.corners.most.away)}
      </p>
      <p className="m-0 text-xs text-muted">Corners are hard to predict: on last season the model got over/under 9.5 corners right 56% of the time. Predictions, not guarantees.</p>
    </div>
  );
}
