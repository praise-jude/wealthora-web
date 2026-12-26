import type { Metadata } from "next";
import Link from "next/link";
import { FaCheck, FaGem, FaXmark } from "react-icons/fa6";
import { site } from "@/lib/site";
import { proRecord } from "@/server/aitips";

export const revalidate = 1800;

export const metadata: Metadata = {
  title: "AI Tips Pro record: every Pro tip, won and lost",
  description: "The full, honest record of Wealthora AI Tips Pro: every finished Pro football tip of the last 60 days, won or lost, with the win rate and the money result.",
  alternates: { canonical: `${site.url}/pro-record` },
};

const pct = (x: number | null) => (x === null ? "–" : `${Math.round(x * 100)}%`);
const money = (x: number | null) => (x === null ? "–" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`);
const dayName = (d: string) => new Date(`${d}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });

export default async function ProRecordPage() {
  const r = await proRecord(60).catch(() => null);
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(28px,5vw,56px)]">
      <div className="mx-auto flex max-w-215 flex-col gap-6">
        <div className="flex flex-col gap-2">
          <span className="flex w-fit items-center gap-2 rounded-full bg-orange-tint px-3 py-1 text-xs font-extrabold tracking-wide text-orange">
            <FaGem aria-hidden /> AI TIPS PRO
          </span>
          <h1 className="m-0 text-[clamp(26px,4vw,40px)] font-extrabold">Our Pro record, every tip</h1>
          <p className="m-0 max-w-2xl text-body">
            Every finished Pro tip of the last 60 days, won or lost: nothing hidden, nothing still to play. Pro tips are picks our AI rates at 90% or higher, and a tip whose
            odds move against it before kick-off is withdrawn openly.
          </p>
        </div>

        {r && (
          <div className="flex flex-col gap-2 rounded-xl border-2 border-orange bg-orange-tint p-5">
            <span className="text-xs font-extrabold tracking-wide text-orange">SINCE THE 90%+ PRO RULE · FROM {dayName(r.rule.since).toUpperCase()}</span>
            {r.rule.n === 0 ? (
              <strong className="text-lg">The new rule&apos;s first results appear here after its first matches.</strong>
            ) : (
              <div className="flex flex-wrap items-end gap-x-6 gap-y-1">
                <strong className="text-4xl">{pct(r.rule.rate)}</strong>
                <span className="text-sm text-body">
                  {r.rule.won} of {r.rule.n} Pro tips won · money {money(r.rule.roi)}
                </span>
              </div>
            )}
            <span className="text-xs text-body">
              From {dayName(r.rule.since)} Pro tips are picks our AI rates 90% or higher (before, 85%+, then 80%+ and earlier 70%+); on a day with very few such picks, its best pick from 85% up. Every result before and after the change is listed below.
            </span>
          </div>
        )}

        {!r || r.all.n === 0 ? (
          <p className="m-0 rounded-xl border border-line bg-card p-5 text-body">The Pro record starts filling as Pro tips are graded.</p>
        ) : (
          <>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-3">
              {[
                ["Won, last 60 days", pct(r.all.rate), `${r.all.won} of ${r.all.n} tips`],
                ["Won, last 7 days", pct(r.week.rate), `${r.week.won} of ${r.week.n} tips`],
                ["Money result, 60 days", money(r.all.roi), "₦1,000 on every tip at the odds shown"],
                ["Withdrawn before kick-off", String(r.withdrawn), "announced, not counted"],
              ].map(([label, value, note]) => (
                <div key={label} className="flex flex-col gap-1 rounded-xl border border-line bg-card p-4">
                  <span className="text-xs text-muted">{label}</span>
                  <strong className="text-2xl">{value}</strong>
                  <span className="text-xs text-muted">{note}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/dashboard/tips-pro" className="inline-flex h-11 items-center gap-2 rounded-lg bg-orange px-5 text-sm font-extrabold text-white no-underline hover:bg-blue">
                <FaGem aria-hidden /> Try Pro free / Get Pro
              </Link>
              <Link href="/tips" className="inline-flex h-11 items-center rounded-lg border border-line bg-card px-5 text-sm font-bold text-ink no-underline">
                Today&apos;s free tips
              </Link>
            </div>
            <div className="flex flex-col gap-4">
              {r.days.map((d) => (
                <div key={d.day} className="overflow-hidden rounded-xl border border-line bg-card">
                  <h2 className="m-0 flex items-center justify-between border-b border-line bg-field px-4 py-2 text-sm font-bold">
                    <span>{dayName(d.day)}</span>
                    <span className="text-muted">
                      {d.won} of {d.tips.length} won
                    </span>
                  </h2>
                  <ul className="m-0 list-none divide-y divide-line p-0">
                    {d.tips.map((t, i) => (
                      <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                        {t.result === "won" ? <FaCheck aria-label="Won" className="text-success" /> : <FaXmark aria-label="Lost" className="text-danger" />}
                        <span className="min-w-0 flex-1">
                          <strong>{t.match}</strong> <span className="text-xs text-muted">· {t.league}</span>
                          <span className="block text-body">
                            {t.label}{" "}
                            <span className="text-xs text-muted">
                              ({pct(t.chance)}
                              {t.odds ? ` · odds ${(t.odds / 100).toFixed(2)}` : ""})
                            </span>
                          </span>
                        </span>
                        <span className={`font-bold tabular-nums ${t.result === "won" ? "text-success" : "text-danger"}`}>{t.score ?? (t.result === "won" ? "Won" : "Lost")}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </>
        )}
        <p className="m-0 text-xs text-muted">18+ · Predictions, not guarantees. Bet only what you can afford to lose. The record updates about every 30 minutes.</p>
      </div>
    </section>
  );
}
