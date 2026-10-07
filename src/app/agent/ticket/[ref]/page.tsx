import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/agent/PrintButton";
import { BetReceipt } from "@/components/BetReceipt";
import { first, get, listAll, Q } from "@/server/appwrite";
import { requireAgent } from "@/server/auth";
import type { BetRow, LegRow } from "@/server/betting";

export const metadata: Metadata = { title: "Ticket" };

/** A plain ticket for one of the agent's own bets, to print or show to the walk-in customer it was placed for. */
export default async function TicketPage({ params }: PageProps<"/agent/ticket/[ref]">) {
  const agent = await requireAgent();
  const { ref } = await params;
  if (!/^BET-[A-F0-9]{8}$/.test(ref)) notFound();
  const bet = await first<BetRow>("bets", [Q.equal("ref", ref)]);
  // The agent's own bets, and the ones they placed for a customer.
  const mine = bet && (bet.placed_by === agent.id || (bet.user_id === agent.id && !bet.placed_by));
  if (!bet || !mine) notFound();
  const customer = bet.placed_by === agent.id ? await get<{ name: string }>("users", bet.user_id) : null;
  const legs = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", bet.$id), Q.asc("created_at")]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link prefetch={false} href="/agent/sales" className="text-sm font-semibold">
          ← Sales
        </Link>
        <PrintButton />
      </div>
      <BetReceipt
        bet={bet}
        legs={legs}
        lines={[`Agent: ${agent.name}`, ...(customer ? [`Customer: ${customer.name}`] : [])]}
        footer={customer ? "This bet is in the customer's own account. Winnings are paid into their wallet." : "Keep this ticket. Winnings are paid in cash by the agent named above, on this ticket only."}
      />
    </>
  );
}
