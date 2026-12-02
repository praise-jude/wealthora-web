import { FaEnvelope, FaFutbol, FaShieldHalved, FaWallet, FaWhatsapp } from "react-icons/fa6";
import { photos } from "@/lib/data/photos";
import { formatPhone, site, whatsappUrl } from "@/lib/site";
import { EmailLink, EmailText } from "@/components/ui/EmailLink";

const section = "px-[clamp(20px,4vw,80px)] py-[clamp(56px,8vw,96px)]";

/** "We're here for you" support banner with direct ways to reach the team. */
export function SupportBanner() {
  return (
    <section className={`${section} bg-card`} aria-labelledby="support-banner-title">
      <div className="mx-auto flex max-w-[780px] flex-col items-center gap-5 text-center">
        <span className="text-[13px] font-semibold tracking-[.2em] text-orange">WE&apos;RE HERE FOR YOU</span>
        <h2 id="support-banner-title" className="m-0 text-[clamp(28px,3.5vw,40px)] font-extrabold leading-tight text-balance">
          Real people, ready to help{site.supportHours ? ` · ${site.supportHours}` : ""}.
        </h2>
        <p className="m-0 max-w-[560px] text-lg leading-relaxed text-body text-pretty">
          Stuck on a deposit, a bet or a withdrawal? Message us and we&apos;ll walk you through it.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <a
            href={whatsappUrl(`Hello ${site.name}, I'd like some help`)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-12 items-center gap-2.5 rounded-full bg-orange px-7 font-bold text-white transition duration-300 hover:scale-105 hover:bg-blue hover:text-white"
          >
            <FaWhatsapp aria-hidden />
            Chat on WhatsApp
          </a>
          <EmailLink
            email={site.supportEmail}
            className="inline-flex h-12 items-center gap-2.5 rounded-full border-2 border-line bg-card px-7 font-bold text-ink transition duration-300 hover:border-orange hover:text-orange"
          >
            <FaEnvelope aria-hidden />
            Email us
          </EmailLink>
        </div>
        <p className="m-0 text-sm text-muted">
          {formatPhone(site.supportWhatsapp)} · <EmailText email={site.supportEmail} />
        </p>
      </div>
    </section>
  );
}

const points = [
  { icon: <FaFutbol />, title: "Bet on the matches you follow", body: "Singles and accumulators with clear odds." },
  { icon: <FaWallet />, title: "One wallet for everything", body: "Deposits, stakes and winnings on one statement." },
  { icon: <FaShieldHalved />, title: "18+ and verified", body: "Identity is checked before withdrawals are paid." },
];

/** Brand panel shown beside the sign-in / sign-up forms on wide screens, over a sports photo. */
export function AuthPanel({ photo = photos.football.tackle }: { photo?: string }) {
  return (
    <div className="relative isolate hidden flex-col justify-between gap-10 overflow-hidden rounded-2xl bg-black p-9 text-white shadow-card lg:flex">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo} alt="" className="absolute inset-0 -z-20 size-full object-cover" />
      {/* Keeps the words readable over the photo. */}
      <div className="absolute inset-0 -z-10 bg-linear-to-b from-black/85 via-black/60 to-black/90" />
      <div className="flex flex-col gap-3">
        <span className="text-[13px] font-semibold tracking-[.2em] text-orange">WEALTHORA BET</span>
        <p className="m-0 text-[28px] font-extrabold leading-tight text-balance">{site.tagline}</p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-5 p-0">
        {points.map((p) => (
          <li key={p.title} className="flex gap-4">
            <span className="grid size-11 flex-none place-items-center rounded-lg bg-white/10 text-lg text-orange" aria-hidden>
              {p.icon}
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="font-bold">{p.title}</span>
              <span className="text-sm text-gray-300">{p.body}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="m-0 text-xs leading-relaxed text-gray-400">18+ only. Betting can be addictive. Bet only what you can afford to lose.</p>
    </div>
  );
}
