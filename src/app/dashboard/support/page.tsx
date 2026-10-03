import type { Metadata } from "next";
import { FaClock, FaEnvelope, FaWhatsapp } from "react-icons/fa6";
import { Card, CardTitle } from "@/components/ui/Card";
import { buttonClasses } from "@/components/ui/Button";
import { requireUser } from "@/server/auth";
import { formatPhone, site, whatsappUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Support" };

export default async function SupportPage() {
  const user = await requireUser();
  // Pre-fill so the team can find the account without asking for it.
  const hello = `Hello Wealthora, I need help with my account (${user.email}).`;

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Support</h1>
      <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
        Questions about deposits, verification, withdrawals or rewards? Reach our team on WhatsApp for the fastest reply, or email us. Never share your password or a
        one-time code with anyone, including us.
      </p>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-4">
        <Card className="flex flex-col gap-4 p-[22px]">
          <CardTitle className="flex items-center gap-2">
            <FaWhatsapp className="text-success" aria-hidden />
            WhatsApp
          </CardTitle>
          <p className="m-0 text-lg font-bold">{formatPhone(site.supportWhatsapp)}</p>
          <a href={whatsappUrl(hello)} target="_blank" rel="noopener noreferrer" className={buttonClasses({ size: "sm", className: "w-fit hover:text-white" })}>
            Chat on WhatsApp
          </a>
        </Card>

        <Card className="flex flex-col gap-4 p-[22px]">
          <CardTitle className="flex items-center gap-2">
            <FaEnvelope className="text-orange" aria-hidden />
            Email
          </CardTitle>
          <p className="m-0 break-all text-lg font-bold">{site.supportEmail}</p>
          <a
            href={`mailto:${site.supportEmail}?subject=${encodeURIComponent("Wealthora support request")}&body=${encodeURIComponent(`Account: ${user.email}\n\n`)}`}
            className={buttonClasses({ size: "sm", variant: "outline", className: "w-fit" })}
          >
            Send an email
          </a>
        </Card>
      </div>

      <Card className="flex items-start gap-3 p-[22px] text-sm text-body">
        <FaClock className="mt-0.5 flex-none text-orange" aria-hidden />
        <span>Include your reference (for example a WDR- or DEP- code from your transactions) so we can help faster.</span>
      </Card>
    </>
  );
}
