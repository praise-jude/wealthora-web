import Link from "next/link";
import { FaCashRegister, FaHandHoldingDollar, FaTicket, FaUserPlus } from "react-icons/fa6";
import { photos } from "@/lib/data/photos";

const section = "px-[clamp(20px,4vw,80px)] py-[clamp(56px,8vw,96px)]";

const perks = [
  { icon: <FaUserPlus />, title: "Sign up your customers", body: "Open accounts for people at your shop or in your area, in a minute each." },
  { icon: <FaCashRegister />, title: "Take cash, fund wallets", body: "Customers pay you in cash and you top up their wallet from your balance." },
  { icon: <FaTicket />, title: "Place bets and print tickets", body: "Bet for walk-in customers at your counter and hand them a printed ticket." },
  { icon: <FaHandHoldingDollar />, title: "Pay out with a code", body: "Customers collect winnings in cash with a one-time code from their wallet." },
];

/** "Become an agent" on the landing page. Agents apply from their dashboard after signing up; an admin approves them. */
export function AgentSection({ rate }: { rate: number }) {
  return (
    <section id="agents" aria-labelledby="agents-title" className={`${section} scroll-mt-16`}>
      <div className="mx-auto grid max-w-[1200px] items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="relative isolate flex min-h-80 flex-col justify-end overflow-hidden rounded-2xl bg-black p-6 text-white shadow-card lg:min-h-[480px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photos.football.keeper} alt="" loading="lazy" className="absolute inset-0 -z-20 size-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-linear-to-t from-black/90 via-black/30 to-transparent" />
          {rate > 0 && (
            <>
              <span className="text-[clamp(44px,6vw,64px)] font-extrabold leading-none text-orange">{rate}%</span>
              <span className="mt-1 max-w-xs text-sm text-gray-200">commission on the net revenue from every customer you bring in, paid monthly</span>
            </>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <span className="text-[13px] font-semibold tracking-[.2em] text-orange">WEALTHORA BET AGENTS</span>
            <h2 id="agents-title" className="m-0 text-[clamp(28px,3.5vw,40px)] font-extrabold leading-tight text-balance">
              Run a Wealthora Bet point in your area
            </h2>
            <p className="m-0 max-w-[560px] leading-relaxed text-body text-pretty">
              Have a shop, a kiosk or a crowd that loves football? Become an agent and earn from every customer you serve. You get your own agent
              area to run it all from your phone.
            </p>
          </div>
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,230px),1fr))] gap-4 p-0">
            {perks.map((p) => (
              <li key={p.title} className="flex gap-3 rounded-lg border border-line bg-card p-4">
                <span className="grid size-10 flex-none place-items-center rounded-lg bg-orange-tint text-orange" aria-hidden>
                  {p.icon}
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="font-bold">{p.title}</span>
                  <span className="text-sm leading-relaxed text-body">{p.body}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-2">
            <ol className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-sm text-body">
              <li>
                <strong className="text-ink">1.</strong> Create a free account
              </li>
              <li>
                <strong className="text-ink">2.</strong> Apply under Agent Portal
              </li>
              <li>
                <strong className="text-ink">3.</strong> We review and switch you on
              </li>
            </ol>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/sign-up?next=/dashboard/agent" className="inline-flex h-12 items-center rounded-full bg-orange px-7 font-bold text-white no-underline hover:bg-blue">
                Apply to become an agent
              </Link>
              <Link href="/sign-in?next=/dashboard/agent" className="text-sm font-semibold">
                Already a member? Sign in to apply
              </Link>
            </div>
            <p className="m-0 text-xs text-muted">Agents must be 18 or over. Only serve customers who are 18 or over and never one who is taking a break from betting.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
