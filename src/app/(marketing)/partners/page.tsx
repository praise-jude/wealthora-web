import type { Metadata } from "next";
import { PartnerForm } from "@/components/landing/PartnerForm";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Games for operators",
  description: `License ${site.name}'s Nigerian-made games for your licensed betting platform: Danfo Rush, Naija Whot!, Ludo Race and Ayo Showdown.`,
  alternates: { canonical: `${site.url}/partners` },
};

const GAMES: [string, string][] = [
  ["Danfo Rush", "A Lagos crash game: jump off the danfo before LASTMA stops it. Up to 1000x."],
  ["Naija Whot!", "The card game everybody knows, against the computer, with full Naija rules."],
  ["Ludo Race", "Red, Green, Yellow or Blue: a fast race every 2 minutes."],
  ["Ayo Showdown", "The Yoruba seed game as a virtual sport, every 3 minutes."],
];

export default function PartnersPage() {
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-[860px] flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[clamp(26px,4vw,40px)] font-extrabold">Games for operators</h1>
          <p className="m-0 text-body">
            Give your players something no other site has: games built in Nigeria, for Nigerians. We license them to licensed betting operators, integrated with your own wallet.
          </p>
        </div>
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
          {GAMES.map(([name, line]) => (
            <li key={name} className="flex flex-col gap-1 rounded-xl border border-line bg-card p-4">
              <strong className="text-lg">{name}</strong>
              <span className="text-sm text-muted">{line}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2 rounded-xl border border-line bg-card p-5 text-sm text-body">
          <strong className="text-base text-ink">How it works</strong>
          <p className="m-0">
            Partnerships are for operators holding a gaming licence in their market. Games go live on a partner platform only after independent testing of their fairness (random-number and payout
            certification) and the approvals your regulator requires. Tell us about your platform and we&apos;ll get in touch.
          </p>
        </div>
        <PartnerForm />
      </div>
    </section>
  );
}
