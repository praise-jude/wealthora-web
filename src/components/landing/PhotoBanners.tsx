import { FaEnvelope, FaWhatsapp } from "react-icons/fa6";
import { ButtonLink } from "@/components/ui/Button";
import { Photo } from "@/components/ui/Photo";
import { formatPhone, site, whatsappUrl } from "@/lib/site";

const section = "px-[clamp(20px,4vw,80px)] py-[clamp(56px,8vw,96px)]";

/** Hero picture: the student-living and hotel showcase. */
export function HeroShowcase() {
  return <Photo name="showcase-square.webp" alt="Student accommodation in the UK and US, and luxury hotel investment" className="absolute inset-[0_0_40px_40px] h-[calc(100%-40px)] w-[calc(100%-40px)] rounded-xl" priority />;
}

const opportunities = [
  {
    image: "uk-student.webp",
    alt: "Modern furnished student room in the UK with a view of Big Ben",
    title: "Student accommodation · UK",
    body: "Safe, modern rooms close to great universities, in places students love to live.",
  },
  {
    image: "us-student.webp",
    alt: "Modern furnished student room in the US with a view of the New York skyline",
    title: "Student accommodation · US",
    body: "Live, learn and grow in comfortable homes near top campuses and busy city life.",
  },
  {
    image: "hotel.webp",
    alt: "Luxury hotel with a pool at sunset",
    title: "Hotel investment",
    body: "Beautiful stays for travellers and business guests, in destinations people return to.",
  },
];

/** Three warm cards showing the kinds of properties members can explore, plus the wide showcase strip. */
export function OpportunitiesSection() {
  return (
    <section className={`${section} bg-card`} aria-labelledby="opportunities-title">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-10">
        <div className="mx-auto flex max-w-[680px] flex-col items-center gap-3 text-center">
          <span className="text-[13px] font-semibold tracking-[.2em] text-orange">OPPORTUNITIES AROUND THE WORLD</span>
          <h2 id="opportunities-title" className="m-0 text-[clamp(28px,3.5vw,40px)] font-extrabold leading-tight text-balance">
            Where the world studies, stays and grows.
          </h2>
          <p className="m-0 leading-relaxed text-body text-pretty">
            From cosy student rooms in London and New York to welcoming hotel stays, explore properties people love to live in and visit, and take your first step with an amount that feels comfortable.
          </p>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] gap-6">
          {opportunities.map((o) => (
            <article key={o.title} className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-card transition-transform duration-300 hover:-translate-y-1">
              <Photo name={o.image} alt={o.alt} className="aspect-[6/7] w-full" />
              <div className="flex flex-col gap-1.5 p-5">
                <h3 className="m-0 text-lg font-bold">{o.title}</h3>
                <p className="m-0 text-sm leading-relaxed text-body">{o.body}</p>
              </div>
            </article>
          ))}
        </div>

        <Photo name="uk-us-hotels.webp" alt="Student accommodation and hotel investment across the UK and the US" className="aspect-[826/420] w-full rounded-2xl shadow-card" />

        <p className="m-0 text-center text-xs leading-relaxed text-muted">
          Illustrative images. Availability, targets and outcomes vary by offering and are not guaranteed. Read each offering&apos;s terms and the risk disclosure before you invest.
        </p>
      </div>
    </section>
  );
}

/** Warm "start your journey" banner: big picture + a few kind words. */
export function NextChapterBanner() {
  return (
    <section className={`${section} bg-page`}>
      <div className="mx-auto grid max-w-[1200px] grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] items-center gap-[clamp(28px,5vw,64px)]">
        <div className="order-2 flex flex-col gap-5 md:order-1">
          <span className="text-[13px] font-semibold tracking-[.2em] text-orange">YOUR NEXT CHAPTER</span>
          <h2 className="m-0 text-[clamp(28px,3.5vw,40px)] font-extrabold leading-tight text-balance">Invest in people. Invest in the future.</h2>
          <p className="m-0 max-w-[520px] text-lg leading-relaxed text-body text-pretty">
            Every great home starts with one confident step. Start small, stay in control and watch your future take shape. We&apos;ll be right beside you, every step of the way.
          </p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[15px] text-body">
            {["Begin with an amount that feels comfortable", "Clear steps, honest numbers, no surprises", "A friendly team whenever you need a hand"].map((t) => (
              <li key={t} className="flex items-start gap-2.5">
                <span className="mt-2 size-1.5 flex-none rounded-full bg-orange" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/sign-up" size="lg">
              Begin your journey
            </ButtonLink>
          </div>
        </div>
        <Photo name="students-hotel.webp" alt="Students studying together on a sunny campus lawn" className="order-1 aspect-[5/3] w-full rounded-2xl shadow-card md:order-2" />
      </div>
    </section>
  );
}

/** "We're here for you" support banner with direct ways to reach the team. */
export function SupportBanner() {
  return (
    <section className={`${section} bg-card`} aria-labelledby="support-banner-title">
      <div className="mx-auto grid max-w-[1200px] grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] items-center gap-[clamp(28px,5vw,64px)]">
        <Photo name="support.webp" alt="A friendly advisory team meeting beside a Dubai skyline window" className="aspect-[4/5] max-h-[560px] w-full rounded-2xl shadow-card" />
        <div className="flex flex-col gap-5">
          <span className="text-[13px] font-semibold tracking-[.2em] text-orange">WE&apos;RE HERE FOR YOU</span>
          <h2 id="support-banner-title" className="m-0 text-[clamp(28px,3.5vw,40px)] font-extrabold leading-tight text-balance">
            Real people, ready to help{site.supportHours ? ` · ${site.supportHours}` : ""}.
          </h2>
          <p className="m-0 max-w-[520px] text-lg leading-relaxed text-body text-pretty">
            Setting up a deposit, sending money across currencies or taking your first investment step? Message us any time. We&apos;ll walk you through it patiently, one step at a time,
            until you feel completely at ease.
          </p>
          <div className="flex flex-wrap gap-3">
            <a
              href={whatsappUrl("Hello Wealthora, I'd like some help")}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-12 items-center gap-2.5 rounded-full bg-orange px-7 font-bold text-white transition duration-300 hover:scale-105 hover:bg-blue hover:text-white"
            >
              <FaWhatsapp aria-hidden />
              Chat on WhatsApp
            </a>
            <a
              href={`mailto:${site.supportEmail}`}
              className="inline-flex h-12 items-center gap-2.5 rounded-full border-2 border-line bg-card px-7 font-bold text-ink transition duration-300 hover:border-orange hover:text-orange"
            >
              <FaEnvelope aria-hidden />
              Email us
            </a>
          </div>
          <p className="m-0 text-sm text-muted">
            {formatPhone(site.supportWhatsapp)} · {site.supportEmail}
          </p>
        </div>
      </div>
    </section>
  );
}

/** Picture panel shown beside the sign-in / sign-up forms on wide screens. */
export function AuthPhoto({ name, alt }: { name: string; alt: string }) {
  return (
    <div className="hidden overflow-hidden rounded-2xl shadow-card lg:block">
      <Photo name={name} alt={alt} className="h-full min-h-[520px] w-full" priority />
    </div>
  );
}
