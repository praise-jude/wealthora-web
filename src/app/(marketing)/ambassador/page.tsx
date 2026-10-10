import type { Metadata } from "next";
import { FaBullhorn, FaGift, FaShareNodes, FaUserCheck } from "react-icons/fa6";
import { ButtonLink } from "@/components/ui/Button";
import { formatMoney } from "@/lib/format";
import { site } from "@/lib/site";
import { ACTIVE_POINTS, VERIFIED_POINTS } from "@/server/ambassador";
import { getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Become a Wealthora Ambassador",
  description: `Share ${site.name} with your friends, earn points for every friend who joins and verifies, and win monthly airtime prizes.`,
  alternates: { canonical: `${site.url}/ambassador` },
};

export default async function AmbassadorInfoPage() {
  const cfg = await getSettings();
  const prizes = [cfg.ambassadorPrize1, cfg.ambassadorPrize2, cfg.ambassadorPrize3];
  const steps = [
    { icon: <FaUserCheck />, t: "Join free", b: "Create your free account and tap Join as an Ambassador." },
    { icon: <FaShareNodes />, t: "Share your link", b: "Post your link and today's tips picture on WhatsApp, Telegram and Facebook." },
    { icon: <FaBullhorn />, t: "Earn points", b: `${VERIFIED_POINTS} points for each friend who verifies their ID, ${ACTIVE_POINTS} more when they use the site 3+ days a month.` },
    { icon: <FaGift />, t: "Win monthly", b: prizes.some((p) => p > 0) ? `Top three each month win airtime (${prizes.filter((p) => p > 0).map((p) => formatMoney(p)).join(" / ")}).` : "Top ambassadors each month are celebrated on the table." },
  ];
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-[860px] flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[clamp(26px,4vw,40px)] font-extrabold">Become a Wealthora Ambassador</h1>
          <p className="m-0 text-body">Love the free AI tips? Share them. Every friend you bring who joins and verifies earns you points on the monthly table.</p>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/dashboard/ambassador" shape="lg">
              Join as an Ambassador
            </ButtonLink>
            <ButtonLink href="/sign-up" shape="lg" variant="outline">
              Create free account
            </ButtonLink>
          </div>
        </div>
        <ol className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
          {steps.map((s, i) => (
            <li key={s.t} className="flex gap-3 rounded-xl border border-line bg-card p-4">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-orange text-white">
                {s.icon}
              </span>
              <span className="flex flex-col gap-0.5">
                <strong>
                  {i + 1}. {s.t}
                </strong>
                <span className="text-sm text-muted">{s.b}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="m-0 text-xs text-muted">Fair play: only real friends who pass ID verification count. No spam, no promises of sure wins, and never invite anyone under 18.</p>
      </div>
    </section>
  );
}
