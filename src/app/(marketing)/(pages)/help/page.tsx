import type { Metadata } from "next";
import Link from "next/link";
import { FaEnvelope, FaWhatsapp } from "react-icons/fa6";
import { HelpSearch } from "@/components/landing/HelpSearch";
import { buttonClasses } from "@/components/ui/Button";
import { help } from "@/lib/data/help";
import { site, whatsappUrl } from "@/lib/site";
import { EmailLink, EmailText } from "@/components/ui/EmailLink";

export const metadata: Metadata = {
  title: "Help centre",
  description: "Answers about betting, deposits, withdrawals, cash out, free bets, two-step login and safer gambling at Wealthora Bet.",
};

export default function HelpPage() {
  return (
    <section className="bg-page px-[clamp(20px,4vw,80px)] py-[clamp(48px,7vw,88px)]">
      <div className="mx-auto flex max-w-[820px] flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[clamp(28px,4vw,40px)] font-extrabold">Help centre</h1>
          <p className="m-0 text-body">How betting, payments and your account work at {site.name}. 18+ only. Please bet responsibly.</p>
        </div>
        <HelpSearch topics={help} />
        <div className="flex flex-col gap-3 rounded-lg border border-line bg-card p-6 shadow-card">
          <h2 className="m-0 text-lg font-extrabold">Still need help?</h2>
          <p className="m-0 text-sm leading-relaxed text-body">
            Signed in? Tap the chat bubble at the bottom of any dashboard page, or open <Link href="/dashboard/support">Support</Link>. You can also reach us here. Never share your password or a login code with anyone, including us.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <a href={whatsappUrl("Hello Wealthora Bet, I need help with")} target="_blank" rel="noopener noreferrer" className={buttonClasses({ size: "sm", className: "hover:text-white" })}>
              <FaWhatsapp aria-hidden /> WhatsApp
            </a>
            <EmailLink email={site.supportEmail} className={buttonClasses({ size: "sm", variant: "outline" })}>
              <FaEnvelope aria-hidden /> <EmailText email={site.supportEmail} />
            </EmailLink>
          </div>
        </div>
      </div>
    </section>
  );
}
