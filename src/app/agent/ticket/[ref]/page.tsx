import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarkPaidButton } from "@/components/agent/MarkPaidButton";
import { PrintButton } from "@/components/agent/PrintButton";
import { formatDateTime, formatMoney } from "@/lib/format";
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
  // A cash ticket: placed at the counter with no customer account, paid out in cash by the agent.
  const cashTicket = bet.user_id === agent.id && !bet.placed_by;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link prefetch={false} href="/agent/sales" className="text-sm font-semibold">
          ← Sales
        </Link>
        <div className="flex flex-wrap items-start gap-3">
          {cashTicket && !bet.cash_paid_at && (bet.status === "won" || bet.status === "void") && (
            <MarkPaidButton betRef={bet.ref} amount={formatMoney((bet.status === "won" ? (bet.payout ?? 0) : bet.stake) / 100, "NGN", 2)} />
          )}
          <PrintButton />
        </div>
      </div>
      {cashTicket && bet.cash_paid_at && (
        <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-center text-sm font-bold text-success print:hidden">
          Paid out in cash on {formatDateTime(bet.cash_paid_at)}. Do not pay this ticket again.
        </p>
      )}
      <BetReceipt
        bet={bet}
        legs={legs}
        lines={[`Agent: ${agent.name}`, ...(customer ? [`Customer: ${customer.name}`] : []), ...(cashTicket && bet.cash_paid_at ? [`PAID OUT ${formatDateTime(bet.cash_paid_at)}`] : [])]}
        footer={customer ? "This bet is in the customer's own account. Winnings are paid into their wallet." : "Keep this ticket. Winnings are paid in cash by the agent named above, on this ticket only."}
      />
    </>
  );
}
