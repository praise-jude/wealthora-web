import type { Metadata } from "next";
import Link from "next/link";
import { FaGem } from "react-icons/fa6";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Card } from "@/components/ui/Card";
import { MetricCard } from "@/components/ui/MetricCard";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { cn } from "@/components/ui/cn";
import { requireAdmin } from "@/server/auth";
import { tipsLive, type LiveTip, type TipState } from "@/server/tipslive";
import { CopyTipsText } from "@/components/CopyTipsText";
import { tipsAsText } from "@/lib/tipstext";
import { proAcca, tipGuard, tipsDay } from "@/server/aitips";

export const metadata: Metadata = { title: "AI Tips Live" };
export const dynamic = "force-dynamic";

const FILTERS = [
  ["all", "All tips"],
  ["pro", "Pro tips"],
  ["free", "Free tips"],
  ["live", "Playing now"],
] as const;
type Filter = (typeof FILTERS)[number][0];
const STATE: Record<TipState, [Tone, string]> = {
  winning: ["success", "Winning now"],
  losing: ["danger", "Losing now"],
  upcoming: ["neutral", "Not started"],
  won: ["success", "Won"],
  lost: ["danger", "Lost"],
  void: ["neutral", "Void"],
};
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" });
const playing = (t: LiveTip) => t.state === "winning" || t.state === "losing";

export default async function AiTipsLivePage({ searchParams }: PageProps<"/admin/ai-tips">) {
  await requireAdmin("users.read");
  const { show } = await searchParams;
  const filter: Filter = FILTERS.some(([k]) => k === show) ? (show as Filter) : "all";
  const [{ tips, scoresOk }, guard] = await Promise.all([tipsLive(), tipGuard().catch(() => null)]);
  const rows = tips.filter((t) => (filter === "pro" ? t.pro : filter === "free" ? !t.pro : filter === "live" ? playing(t) : true));
  const count = (s: TipState) => tips.filter((t) => t.state === s).length;
  const anyLive = tips.some(playing);
  // Every tip still to play, free and Pro, as arranged text to paste into a bet slip.
  const asText = tipsAsText(tipsDay(), tips, proAcca(tips));

  return (
    <>
      <AutoRefresh every={anyLive ? 30_000 : 120_000} />
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">AI Tips Live</h1>
        <p className="m-0 text-sm text-body">
          Today&apos;s AI picks, free and <FaGem aria-label="Pro" className="inline text-orange" /> Pro, with each match&apos;s live score once it kicks off and how the pick stands
          right now. Refreshes every {anyLive ? "30 seconds" : "2 minutes"}.
        </p>
      </div>

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <span className="min-w-55 flex-1 text-sm text-body">
          <strong className="text-ink">Advertise Pro with its record.</strong> Yesterday&apos;s Pro results as a picture (wins and losses, never today&apos;s picks): save it and
          post it to WhatsApp Status, Instagram or Facebook. The free Telegram channel gets it by itself every morning.
        </span>
        <a href="/tips/pro-results" target="_blank" rel="noopener noreferrer" download className="inline-flex h-10 items-center rounded-lg bg-orange px-4 text-sm font-bold text-white no-underline hover:bg-blue">
          Yesterday&apos;s Pro results picture
        </a>
      </Card>

      {guard && (
        <Card className="flex flex-col gap-1.5 p-4 text-sm">
          <strong className="text-ink">🤖 AI self-check{guard.at ? ` · ${new Date(guard.at).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}</strong>
          <span className="text-body">
            Pro line <strong>{Math.round(guard.proLine * 100)}%</strong>
            {guard.pro30 ? ` · Pro last 30 days: ${guard.pro30.won} won of ${guard.pro30.n}` : ""} · paused pick types: <strong>{guard.blocked.length ? guard.blocked.join(", ") : "none"}</strong> ·
            calibration for tips: <strong>{guard.calAuto ? "ON" : "off"}</strong>
            {guard.calTest ? ` (test: ${guard.calTest.n} matches, ${guard.calTest.cal.toFixed(3)} vs bookmakers ${guard.calTest.book.toFixed(3)})` : ""}
          </span>
          <span className="text-xs text-muted">{guard.note} The AI checks this every morning before making the tips and adjusts by itself.</span>
        </Card>
      )}

      <CopyTipsText text={asText} title="Copy today's tips as text (free + Pro, for your bet slip)" />

      <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-3">
        <MetricCard label="Tips today" value={String(tips.length)} note={`${tips.filter((t) => t.pro).length} Pro · ${tips.filter((t) => !t.pro).length} free`} />
        <MetricCard label="Winning now" value={String(count("winning"))} note="live" />
        <MetricCard label="Losing now" value={String(count("losing"))} note="live" />
        <MetricCard label="Won · Lost" value={`${count("won")} · ${count("lost")}`} note={`${count("upcoming")} still to start`} />
      </section>

      <nav aria-label="Show" className="flex flex-wrap gap-2">
        {FILTERS.map(([k, label]) => (
          <Link
            key={k}
            href={k === "all" ? "/admin/ai-tips" : `/admin/ai-tips?show=${k}`}
            aria-current={k === filter ? "page" : undefined}
            className={cn("inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-semibold no-underline", k === filter ? "border-orange bg-orange-tint text-ink" : "border-line bg-card text-muted hover:text-ink")}
          >
            {label}
          </Link>
        ))}
      </nav>

      {!scoresOk && <p className="m-0 rounded-lg border border-peach bg-orange-tint px-4 py-3 text-sm text-body">Live scores can&apos;t be loaded right now; tips show their last known state. Try again in a minute.</p>}

      <Card className="overflow-hidden p-0">
        {rows.length === 0 ? (
          <p className="m-0 p-5 text-sm text-muted">{tips.length ? "No tips in this view." : "No AI tips today yet. They're made in the morning once the day's matches have odds."}</p>
        ) : (
          <ul className="m-0 list-none divide-y divide-line p-0">
            {rows.map((t) => {
              const [tone, label] = STATE[t.state];
              const live = playing(t);
              return (
                <li key={t.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 text-sm", live && (t.state === "winning" ? "bg-success-tint/40" : "bg-danger-tint/40"))}>
                  <span className="w-14 text-xs tabular-nums text-muted">{time(t.startsAt)}</span>
                  <span className="flex min-w-55 flex-1 flex-col">
                    <span className="flex items-center gap-1.5 font-semibold">
                      {t.pro && <FaGem aria-label="Pro tip" className="text-orange" />}
                      {t.scoreId ? (
                        <Link href={`/dashboard/football/match/${t.scoreId}`} className="text-ink no-underline hover:text-orange">{t.match}</Link>
                      ) : (
                        t.match
                      )}
                    </span>
                    <span className="text-xs text-muted">{t.league}</span>
                  </span>
                  <span className="flex w-48 flex-col">
                    <span className="font-bold text-orange">{t.label}</span>
                    <span className="text-xs text-muted">{Math.round(t.chance / 10)}% chance{t.odds ? ` · odds ${(t.odds / 100).toFixed(2)}` : ""} · fair {(1000 / t.chance).toFixed(2)}</span>
                  </span>
                  <span className={cn("flex w-20 flex-col items-center", live && "text-danger")}>
                    <span className="text-lg font-extrabold tabular-nums">{t.live?.score ?? "–"}</span>
                    <span className="text-xs font-bold">{t.live?.minute ?? ""}</span>
                  </span>
                  <span className="w-28 text-right">
                    <StatusBadge tone={tone}>{label}</StatusBadge>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <p className="m-0 text-xs text-muted">&quot;Winning now&quot; means the pick would win if the match ended at the current score. Final results are graded automatically after full time.</p>
    </>
  );
}
