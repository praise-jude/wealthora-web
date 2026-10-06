import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { formatOdds } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireAgent } from "@/server/auth";
import { getMany } from "@/server/appwrite";
import { counterBets, shopDays } from "@/server/shop";

export const metadata: Metadata = { title: "Sales" };
const naira = (kobo: number) => formatMoney(kobo / 100);
const badge: Record<string, [Tone, string]> = { open: ["info", "Open"], won: ["success", "Won"], lost: ["danger", "Lost"], void: ["neutral", "Cancelled"], cashed: ["success", "Cashed out"] };

export default async function AgentSalesPage() {
  const agent = await requireAgent();
  const [days, real] = await Promise.all([shopDays(agent.id, 30), counterBets(agent.id, 60)]);
  const users = await getMany<{ name: string }>("users", real.filter((b) => b.forCustomer).map((b) => b.userId));
  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Sales</h1>
      <Card className="flex flex-col gap-1 overflow-x-auto p-5">
        <CardTitle className="mb-2">Last 30 days, day by day</CardTitle>
        {days.length === 0 ? (
          <p className="m-0 py-4 text-sm text-muted">No activity yet.</p>
        ) : (
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                {["Day", "Bets", "Staked", "Winnings paid to you", "Sent to customers", "Cash paid out"].map((h) => (
                  <th key={h} className="border-b border-line py-2 pr-4 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.day} className="tabular-nums">
                  <td className="border-b border-line-soft py-2 pr-4 font-semibold">{d.day}</td>
                  <td className="border-b border-line-soft py-2 pr-4">{d.bets}</td>
                  <td className="border-b border-line-soft py-2 pr-4">{naira(d.staked)}</td>
                  <td className="border-b border-line-soft py-2 pr-4">{naira(d.won)}</td>
                  <td className="border-b border-line-soft py-2 pr-4">{naira(d.funded)}</td>
                  <td className="border-b border-line-soft py-2 pr-4">{naira(d.cashPaid)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Card className="flex flex-col gap-1 p-5">
        <CardTitle className="mb-2">Your counter bets</CardTitle>
        {real.length === 0 ? (
          <p className="m-0 py-4 text-sm text-muted">
            No real-money bets yet. <Link href="/agent/bet">Place a bet</Link> for a customer and its ticket appears here.
          </p>
        ) : (
          <ul className="m-0 list-none p-0">
            {real.map((b) => {
              const [tone, text] = badge[b.status] ?? ["neutral", b.status];
              return (
                <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft py-3 text-sm first:border-t-0">
                  <div className="flex min-w-0 flex-1 basis-52 flex-col">
                    <span className="truncate font-semibold">
                      {b.legs > 1 ? `Accumulator · ${b.legs} picks` : "Single"} · {b.forCustomer ? (users.get(b.userId)?.name ?? "Customer") : "your own account"}
                    </span>
                    <span className="text-xs text-muted">
                      <span className="font-mono">{b.ref}</span> · {formatDateTime(b.createdAt)} · odds {formatOdds(b.odds)}
                    </span>
                  </div>
                  <span className="tabular-nums">
                    {formatMoney(b.stake / 100, "NGN", 2)} → {formatMoney((b.status === "open" ? b.potential : (b.payout ?? 0)) / 100, "NGN", 2)}
                  </span>
                  <StatusBadge tone={tone}>{text}</StatusBadge>
                  <Link prefetch={false} href={`/agent/ticket/${b.ref}`} className="text-xs font-semibold">
                    Ticket →
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
