import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireUser } from "@/server/auth";
import { myPicks, pickStreak, settlePicks } from "@/server/picks";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "My predictions" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; cls: string }> = {
  won: { label: "All right", cls: "border-success text-success" },
  lost: { label: "Missed", cls: "border-danger text-danger" },
  pending: { label: "Waiting for the result", cls: "border-orange text-orange" },
  void: { label: "Void", cls: "border-line text-muted" },
};

/**
 * My predictions: the picks the member saved themselves, and how they did. This is a personal record only — nothing here is a bet
 * and no money is involved, so the record is deliberately blunt about misses as well as hits.
 */
export default async function MyPredictionsPage() {
  const user = await requireUser();
  // Settle anything finished first, so the record is never stale on arrival.
  await settlePicks().catch(() => {});
  const [picks, streak] = await Promise.all([myPicks(user.id), pickStreak(user.id)]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">My predictions</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          The picks you saved yourself, and how they actually went. This is your own record, not a bet: no money is involved and nothing is
          paid out. Misses are shown as plainly as hits.
        </p>
      </div>

      <Card className="flex flex-wrap gap-6 p-5">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Current run</span>
          <strong className="text-2xl tabular-nums">{streak.current}</strong>
          <span className="text-xs text-muted">matches with every pick right, in a row</span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Best run</span>
          <strong className="text-2xl tabular-nums">{streak.best}</strong>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Matches right</span>
          <strong className="text-2xl tabular-nums">
            {streak.won} / {streak.won + streak.lost}
          </strong>
          <span className="text-xs text-muted">{streak.pending} still waiting</span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Single picks right</span>
          <strong className="text-2xl tabular-nums">
            {streak.right} / {streak.total}
          </strong>
          <span className="text-xs text-muted">each outcome counted on its own</span>
        </div>
      </Card>

      {picks.length === 0 ? (
        <EmptyState
          icon="🎯"
          title="No predictions saved yet"
          body="Open any match and save the outcomes you agree with. They are settled from the final score and counted here."
          action={<Link href="/matches" className="text-sm font-semibold text-orange">Browse matches →</Link>}
        />
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {picks.map((p) => {
            const st = STATUS[p.status] ?? STATUS.pending!;
            return (
              <li key={p.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-col gap-0.5">
                    <strong className="text-sm">{p.match}</strong>
                    <span className="text-xs text-muted">
                      {p.league} · {formatDateTime(p.startsAt)}
                    </span>
                  </div>
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${st.cls}`}>{st.label}</span>
                </div>
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {p.picks.map((k) => (
                    <li key={`${k.market}:${k.outcome}`} className="flex justify-between gap-3 text-sm">
                      <span>{k.label}</span>
                      <span className="tabular-nums text-muted">{Math.round(k.chance * 100)}% when you picked it</span>
                    </li>
                  ))}
                </ul>
                {p.score && (
                  <p className="m-0 text-xs text-muted">
                    Full time {p.score} · {p.right ?? 0} of {p.total ?? 0} right
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="m-0 text-xs text-muted">
        Predictions are never guarantees. Your record here is only a count of what happened, and it does not mean future picks will do
        the same. 18+.
      </p>
    </>
  );
}
