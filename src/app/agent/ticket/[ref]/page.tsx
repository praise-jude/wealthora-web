import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/agent/PrintButton";
import { formatOdds } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import { first, get, listAll, Q } from "@/server/appwrite";
import { requireAgent } from "@/server/auth";
import type { BetRow, LegRow } from "@/server/betting";

export const metadata: Metadata = { title: "Ticket" };
const money = (kobo: number) => formatMoney(kobo / 100, "NGN", 2);
const result: Record<string, string> = { open: "Open", won: "WON", lost: "Lost", void: "Cancelled", cashed: "Cashed out" };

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
      <article className="mx-auto flex w-full max-w-[380px] flex-col gap-3 rounded-lg border border-line bg-white p-5 font-mono text-[13px] text-black">
        <header className="flex flex-col items-center gap-0.5 border-b border-dashed border-gray-400 pb-3 text-center">
          <span className="text-base font-extrabold tracking-widest">WEALTHORA BET</span>
          <span>Agent: {agent.name}</span>
          {customer && <span>Customer: {customer.name}</span>}
          <span>{formatDateTime(bet.created_at)}</span>
          <span className="text-sm font-bold">{bet.ref}</span>
        </header>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {legs.map((l) => (
            <li key={l.$id} className="flex justify-between gap-3">
              <span className="min-w-0">
                {l.label}
                {l.status !== "open" && <span className="block text-[11px] uppercase">{l.status === "void" ? "cancelled" : l.status}</span>}
              </span>
              <span className="font-bold">{formatOdds(l.odds)}</span>
            </li>
          ))}
        </ul>
        <dl className="m-0 grid grid-cols-[1fr_auto] gap-y-1 border-t border-dashed border-gray-400 pt-3">
          <dt>Total odds</dt>
          <dd className="m-0 font-bold">{formatOdds(bet.odds)}</dd>
          <dt>Stake</dt>
          <dd className="m-0 font-bold">{money(bet.stake)}</dd>
          <dt>{bet.status === "open" ? "Pays if it wins" : "Paid"}</dt>
          <dd className="m-0 font-bold">{money(bet.status === "open" ? bet.potential : (bet.payout ?? 0))}</dd>
          <dt>Result</dt>
          <dd className="m-0 font-bold">{result[bet.status] ?? bet.status}</dd>
        </dl>
        <p className="m-0 border-t border-dashed border-gray-400 pt-3 text-center text-[11px] leading-relaxed">
          {customer ? "This bet is in the customer's own account. Winnings are paid into their wallet." : "Keep this ticket. Winnings are paid in cash by the agent named above, on this ticket only."} Cancelled matches are refunded or dropped from the bet. 18+ only. Bet responsibly.
        </p>
      </article>
    </>
  );
}
