import type { Metadata } from "next";
import Link from "next/link";
import { FaClock, FaEnvelope, FaWhatsapp } from "react-icons/fa6";
import { Card, CardTitle } from "@/components/ui/Card";
import { buttonClasses } from "@/components/ui/Button";
import { NewTicketForm } from "@/components/SupportForms";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { requireUser } from "@/server/auth";
import { myTickets } from "@/server/queries/support";
import { callUrl, formatPhone, site, whatsappUrl } from "@/lib/site";
import { EmailLink, EmailText } from "@/components/ui/EmailLink";

export const metadata: Metadata = { title: "Support" };

export default async function SupportPage() {
  const user = await requireUser();
  const tickets = await myTickets(user.id);
  // Pre-fill so the team can find the account without asking for it.
  const hello = `Hello Wealthora Bet, I need help with my account (${user.email}).`;

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Support</h1>
      <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
        Questions about deposits, verification, withdrawals or rewards? Many answers are in the <Link href="/help">Help centre</Link>. To talk to us, tap the chat bubble at the bottom of any page, message us on WhatsApp, or email us. Never
        share your password or a one-time code with anyone, including us.
      </p>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-4">
        <Card className="flex flex-col gap-4 p-[22px]">
          <CardTitle className="flex items-center gap-2">
            <FaWhatsapp className="text-success" aria-hidden />
            WhatsApp and calls
          </CardTitle>
          <p className="m-0 text-lg font-bold">{formatPhone(site.supportWhatsapp)}</p>
          <a href={whatsappUrl(hello)} target="_blank" rel="noopener noreferrer" className={buttonClasses({ size: "sm", className: "w-fit hover:text-white" })}>
            Chat on WhatsApp
          </a>
          <a href={callUrl()} className="w-fit text-sm font-semibold">
            Or call {formatPhone(site.supportWhatsapp)}
          </a>
        </Card>

        <Card className="flex flex-col gap-4 p-[22px]">
          <CardTitle className="flex items-center gap-2">
            <FaEnvelope className="text-orange" aria-hidden />
            Email
          </CardTitle>
          <p className="m-0 break-all text-lg font-bold"><EmailText email={site.supportEmail} /></p>
          <EmailLink
            email={site.supportEmail}
            query={`?subject=${encodeURIComponent("Wealthora Bet support request")}&body=${encodeURIComponent(`Account: ${user.email}\n\n`)}`}
            className={buttonClasses({ size: "sm", variant: "outline", className: "w-fit" })}
          >
            Send an email
          </EmailLink>
        </Card>
      </div>

      <Card className="flex flex-col gap-4 p-[22px]">
        <CardTitle>Send us a request</CardTitle>
        <NewTicketForm />
      </Card>

      {tickets.length > 0 && (
        <Card className="flex flex-col gap-1 p-[22px]">
          <CardTitle className="mb-2">Your requests</CardTitle>
          <ul className="m-0 list-none p-0">
            {tickets.map((t) => (
              <li key={t.id} className="border-t border-line-soft first:border-t-0">
                <Link prefetch={false} href={`/dashboard/support/${t.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-ink hover:text-ink">
                  <div className="flex min-w-0 flex-1 basis-52 flex-col">
                    <span className="truncate text-sm font-semibold">{t.subject}</span>
                    <span className="text-xs text-muted">
                      {t.category} · {t.updated}
                    </span>
                  </div>
                  <StatusBadge tone={t.status === "closed" ? "neutral" : t.status === "answered" ? "success" : "warning"}>
                    {t.status === "closed" ? "Closed" : t.status === "answered" ? "Answered" : "Waiting for us"}
                  </StatusBadge>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="flex items-start gap-3 p-[22px] text-sm text-body">
        <FaClock className="mt-0.5 flex-none text-orange" aria-hidden />
        <span>Include your reference (for example a WDR- or DEP- code from your transactions) so we can help faster.</span>
      </Card>
    </>
  );
}
