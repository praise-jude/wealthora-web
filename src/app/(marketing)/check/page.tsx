import type { Metadata } from "next";
import { TicketChecker } from "@/components/TicketChecker";

export const metadata: Metadata = {
  title: "Check a ticket",
  description: "Check any Wealthora Bet ticket or booking code: picks, odds, scores and whether it won.",
};

/** Public ticket checker: type or scan a ticket code (or open the link in a receipt's QR code). No login needed. */
export default async function CheckPage({ searchParams }: PageProps<"/check">) {
  const sp = await searchParams;
  const code = typeof sp.code === "string" ? sp.code.slice(0, 20) : "";
  return (
    <section className="px-[clamp(20px,4vw,80px)] py-[clamp(40px,6vw,72px)]">
      <div className="mx-auto flex max-w-[760px] flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[clamp(28px,4vw,40px)] font-extrabold leading-tight">Check a ticket</h1>
          <p className="m-0 text-body">
            Type the code from a ticket (like <strong className="font-mono">BET-575A830A</strong>) or scan its QR code to see the picks, scores and whether it won. You can also
            check a 6-character booking code. No login needed, and no names are shown.
          </p>
        </div>
        <TicketChecker initialCode={code} />
      </div>
    </section>
  );
}
