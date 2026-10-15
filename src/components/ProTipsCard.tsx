import { FaCheck, FaGem, FaLock, FaTelegram } from "react-icons/fa6";

type Locked = { league: string; match: string };
const naira = (n: number) => `₦${n.toLocaleString("en-US")}`;

/**
 * The AI Tips Pro offer on /tips: what Pro adds, the real prices, the honest 30-day record and a locked preview of today's Pro
 * matches (match names only; the picks stay hidden). Prices come from Admin → Settings (proWeekPrice / proMonthPrice).
 */
export function ProTipsCard({ count, locked, weekPrice, monthPrice, record, href }: { count: number; locked: Locked[]; weekPrice: number; monthPrice: number; record: { rate: number | null; won: number; lost: number }; href: string }) {
  return (
    <div id="pro" className="relative overflow-hidden rounded-3xl bg-[linear-gradient(135deg,#0b0f19_0%,#1a1306_55%,#4a3204_100%)] p-[clamp(18px,3vw,28px)] text-white ring-1 ring-yellow-500/30">
      <span aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-yellow-400/20 blur-3xl" />
      <div className="relative flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 rounded-full bg-[linear-gradient(90deg,#facc15,#f59e0b)] px-3 py-1 text-xs font-extrabold uppercase tracking-widest text-black">
            <FaGem aria-hidden /> AI Tips Pro
          </span>
          {record.rate !== null && (
            <span className="text-xs text-white/70">
              Last 30 days: <strong className="text-white">{record.rate}%</strong> hit rate · {record.won} won · {record.lost} lost
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-[clamp(24px,3.4vw,34px)] font-extrabold leading-tight">
            {count} more tip{count === 1 ? "" : "s"} today, <span className="bg-[linear-gradient(90deg,#fde68a,#f59e0b)] bg-clip-text text-transparent">for Pro members</span>
          </h2>
          <p className="m-0 max-w-xl text-sm text-white/80">Same model, same honest record: every Pro tip is graded in public too.</p>
        </div>

        {locked.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {locked.slice(0, 4).map((l) => (
              <li key={l.match} className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.06] px-4 py-3 ring-1 ring-white/10">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-xs text-white/60">{l.league}</span>
                  <strong className="truncate">{l.match}</strong>
                </span>
                <span className="flex flex-none items-center gap-2">
                  <span aria-hidden className="h-4 w-24 rounded bg-white/20 blur-[3px]" />
                  <FaLock className="text-yellow-400" aria-label="Pro only" />
                </span>
              </li>
            ))}
            {count > locked.slice(0, 4).length && <li className="text-center text-xs text-white/60">+ {count - locked.slice(0, 4).length} more Pro tips</li>}
          </ul>
        )}

        <ul className="m-0 grid list-none gap-2 p-0 text-sm sm:grid-cols-2">
          {["Up to 10 extra tips every day", "The Pro accumulator, with its real chance", "Private Pro Telegram channel every morning", "Reasons and results for every Pro tip"].map((x) => (
            <li key={x} className="flex items-center gap-2">
              <FaCheck className="flex-none text-yellow-400" aria-hidden /> {x}
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center gap-3">
          <a href={href} className="inline-flex h-12 items-center gap-2 rounded-xl bg-[linear-gradient(90deg,#facc15,#f59e0b)] px-6 font-extrabold text-black no-underline shadow-[0_8px_24px_rgba(245,158,11,0.35)] hover:brightness-105">
            <FaGem aria-hidden /> Get Pro · {naira(weekPrice)} a week
          </a>
          <span className="text-sm text-white/75">
            or {naira(monthPrice)} a month · paid from your wallet <FaTelegram className="inline text-sky-400" aria-hidden />
          </span>
        </div>
        <a href="/tips/image?pro=1" target="_blank" rel="noopener" className="w-fit text-xs font-semibold text-yellow-300">
          Share the Pro picture (WhatsApp Status, Instagram) →
        </a>
        <p className="m-0 text-xs text-white/50">18+ · Predictions, not guarantees. Pro doesn&apos;t make any tip sure; bet only what you can afford to lose.</p>
      </div>
    </div>
  );
}
