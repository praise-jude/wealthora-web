import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FaCheck, FaGem, FaXmark } from "react-icons/fa6";
import { Card, CardTitle } from "@/components/ui/Card";
import { TipPlayForm } from "@/components/dashboard/TipPlayForm";
import { requireUser } from "@/server/auth";
import { tipsDay, tipsFor } from "@/server/aitips";
import { aiOff } from "@/server/gamecontrols";
import { myPlays } from "@/server/tipplays";
import { proUntil } from "@/server/tipspro";

export const metadata: Metadata = { title: "Tips I played" };
export const dynamic = "force-dynamic";

const naira = (n: number) => `${n < 0 ? "−" : ""}₦${Math.abs(n).toLocaleString("en-US")}`;
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" });
const dayName = (d: string) => new Date(`${d}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short" });

export default async function TipTrackerPage() {
  const user = await requireUser();
  if (await aiOff("tips")) redirect("/dashboard");
  const isPro = Boolean(await proUntil(user.id));
  const [today, mine] = await Promise.all([tipsFor(tipsDay(), isPro), myPlays(user.id, 90)]);
  const open = today.filter((t) => t.result === "pending").sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const played = new Map(mine.plays.map((p) => [p.tipId, p]));
  const history = mine.plays.filter((p) => p.result !== "pending");

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Tips I played</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Tick the AI tips you actually bet, with your stake and the odds you got, and see your own profit or loss as they are graded. It&apos;s your private record: nothing
          is bet here and no money moves.
        </p>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,160px),1fr))] gap-3">
        {[
          ["Your profit, 90 days", naira(mine.profit), mine.staked ? `on ${naira(mine.staked)} staked` : "no graded plays yet"],
          ["Return", mine.roi === null ? "–" : `${mine.roi >= 0 ? "+" : ""}${(mine.roi * 100).toFixed(1)}%`, "profit ÷ stakes"],
          ["Won", String(mine.won), `${mine.lost} lost`],
        ].map(([label, value, note]) => (
          <Card key={label} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{label}</span>
            <strong className="text-2xl">{value}</strong>
            <span className="text-xs text-muted">{note}</span>
          </Card>
        ))}
      </div>

      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>Today&apos;s tips still to play</CardTitle>
        {open.length === 0 ? (
          <p className="m-0 text-sm text-muted">
            No tips left to play today. New tips come every morning on the <Link href="/tips">AI Tips page</Link>.
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
            {open.map((t) => {
              const p = played.get(t.id);
              return (
                <li key={t.id} className="flex flex-col gap-2 py-3">
                  <span className="text-sm">
                    <strong>{t.match}</strong>{" "}
                    <span className="text-xs text-muted">
                      · {time(t.startsAt)} · {t.league}
                      {t.pro && (
                        <>
                          {" "}
                          · <FaGem aria-hidden className="inline text-orange" /> Pro
                        </>
                      )}
                    </span>
                    <span className="block text-body">
                      {t.label} <span className="text-xs text-muted">({Math.round(t.chance / 10)}%)</span>
                    </span>
                  </span>
                  <TipPlayForm tipId={t.id} odds={t.odds} played={p ? { stake: p.stake, odds: p.odds } : null} />
                </li>
              );
            })}
          </ul>
        )}
        {!isPro && (
          <Link href="/dashboard/tips-pro" className="w-fit text-sm font-bold">
            Get Pro for the 85%+ Pro tips →
          </Link>
        )}
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>Your graded plays</CardTitle>
        {history.length === 0 ? (
          <p className="m-0 text-sm text-muted">Your plays appear here once their matches are graded.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
            {history.map((p) => (
              <li key={p.tipId} className="flex items-center gap-3 py-2.5 text-sm">
                {p.result === "won" ? <FaCheck aria-label="Won" className="shrink-0 text-success" /> : p.result === "lost" ? <FaXmark aria-label="Lost" className="shrink-0 text-danger" /> : <span className="w-3.5 shrink-0 text-center text-muted">–</span>}
                <span className="min-w-0 flex-1">
                  <strong>{p.match}</strong> <span className="text-xs text-muted">· {dayName(p.day)}</span>
                  <span className="block text-xs text-muted">
                    {p.label} · ₦{p.stake.toLocaleString("en-US")} at {p.odds.toFixed(2)}
                    {p.score ? ` · ${p.score}` : ""}
                    {p.result === "void" || p.result === "withdrawn" ? " · not counted" : ""}
                  </span>
                </span>
                <span className={`font-bold tabular-nums ${(p.profit ?? 0) > 0 ? "text-success" : (p.profit ?? 0) < 0 ? "text-danger" : "text-muted"}`}>{naira(p.profit ?? 0)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="m-0 text-xs text-muted">18+ · Predictions, not guarantees. Bet only what you can afford to lose.</p>
    </>
  );
}
