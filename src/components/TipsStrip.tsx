import Link from "next/link";
import { FaStar } from "react-icons/fa6";
import { formatOdds } from "@/lib/betting";
import { formatDateTime } from "@/lib/format";
import type { TipView } from "@/server/tips";
import { BoostBet } from "@/components/dashboard/BoostBet";

/** Featured picks as one-tap slips. Signed-in members load the picks into their slip; visitors are sent to sign up. */
export function TipsStrip({ tips, signedIn, dark }: { tips: TipView[]; signedIn: boolean; dark?: boolean }) {
  if (tips.length === 0) return null;
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-4">
      {tips.map((t) => (
        <article key={t.id} className={`flex flex-col gap-3 rounded-2xl border p-5 shadow-card ${dark ? "border-white/10 bg-white/5 text-white" : "border-line bg-card"}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-[.14em] text-orange">
                <FaStar aria-hidden /> {t.boostOdds ? "BOOSTED COMBO" : "FEATURED"}
              </span>
              <h3 className="m-0 text-lg font-extrabold">{t.title}</h3>
              {t.note && <p className={`m-0 text-sm ${dark ? "text-gray-300" : "text-body"}`}>{t.note}</p>}
            </div>
            <span className="flex flex-col items-end">
              <span className={`text-[11px] ${dark ? "text-gray-400" : "text-muted"}`}>Total odds</span>
              {t.boostOdds ? (
                <span className="flex items-baseline gap-2">
                  <s className={`text-sm tabular-nums ${dark ? "text-gray-400" : "text-muted"}`}>{formatOdds(t.odds)}</s>
                  <span className="text-2xl font-extrabold tabular-nums text-orange">{formatOdds(t.boostOdds)}</span>
                </span>
              ) : (
                <span className="text-2xl font-extrabold tabular-nums text-orange">{formatOdds(t.odds)}</span>
              )}
            </span>
          </div>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {t.legs.map((l, i) => (
              <li key={i} className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ${dark ? "bg-black/30" : "bg-field"}`}>
                <span className="flex min-w-0 flex-col">
                  <span className="font-semibold">{l.pick}</span>
                  <span className={`truncate text-xs ${dark ? "text-gray-400" : "text-muted"}`}>
                    {l.match} · {formatDateTime(l.startsAt)}
                  </span>
                </span>
                <span className="font-bold tabular-nums">{formatOdds(l.odds)}</span>
              </li>
            ))}
          </ul>
          {signedIn && t.boostOdds ? (
            <BoostBet tipId={t.id} odds={t.boostOdds} maxStake={t.maxStake} />
          ) : (
          <Link
            href={signedIn ? `/dashboard/sports?code=${t.code}` : "/sign-up"}
            prefetch={false}
            className="mt-auto inline-flex h-11 items-center justify-center rounded-full bg-orange px-6 text-sm font-bold text-white no-underline hover:bg-blue"
          >
            {signedIn ? "Add to my slip" : "Join to bet on these"}
          </Link>
          )}
        </article>
      ))}
    </div>
  );
}
