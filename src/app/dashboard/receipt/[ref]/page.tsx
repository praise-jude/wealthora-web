import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/agent/PrintButton";
import { BetReceipt } from "@/components/BetReceipt";
import { first, listAll, Q } from "@/server/appwrite";
import { requireUser } from "@/server/auth";
import type { BetRow, LegRow } from "@/server/betting";

export const metadata: Metadata = { title: "Bet receipt" };

/** A member's receipt for one of their own bets, to print or save as PDF. */
export default async function ReceiptPage({ params }: PageProps<"/dashboard/receipt/[ref]">) {
  const user = await requireUser();
  const { ref } = await params;
  if (!/^BET-[A-F0-9]{8}$/.test(ref)) notFound();
  const bet = await first<BetRow>("bets", [Q.equal("ref", ref)]);
  if (!bet || bet.user_id !== user.id) notFound();
  const legs = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", bet.$id), Q.asc("created_at")]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link prefetch={false} href="/dashboard/bets" className="text-sm font-semibold">
          ← My Bets
        </Link>
        <PrintButton label="Print receipt" />
      </div>
      <BetReceipt
        bet={bet}
        legs={legs}
        lines={[`Customer: ${user.name}`]}
        footer="This bet is in your Wealthora Bet account. Winnings are paid into your wallet automatically."
      />
      <p className="m-0 text-center text-xs text-muted print:hidden">Tip: choose &quot;Save as PDF&quot; in the print window to keep a copy on your phone.</p>
    </>
  );
}
