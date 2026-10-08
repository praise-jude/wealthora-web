import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/components/ui/cn";
import { formatDateTime, formatMoney } from "@/lib/format";
import { clockNow } from "@/lib/virtual";
import { agentOps } from "@/server/agentops";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "Agents · Sales & cash" };
export const dynamic = "force-dynamic";

const money = (kobo: number) => formatMoney(kobo / 100);
const PERIODS = [
  { key: "today", label: "Today" },
  { key: "7", label: "7 days" },
  { key: "30", label: "30 days" },
] as const;

/** Each agent's counter sales and cash for a period: what they took in, paid out, should be holding, and still owe. */
export default async function AgentCashPage({ searchParams }: PageProps<"/admin/agents/cash">) {
  await requireAdmin("rewards.manage");
  const sp = await searchParams;
  const period = sp.p === "7" || sp.p === "30" ? sp.p : "today";
  const now = clockNow();
  // "Today" starts at midnight Nigeria time.
  const since = period === "today" ? Date.parse(`${new Date(now + 3_600_000).toISOString().slice(0, 10)}T00:00:00+01:00`) : now - Number(period) * 86_400_000;
  const rows = await agentOps(since);
  const sum = (k: keyof (typeof rows)[number]) => rows.reduce((s, r) => s + Number(r[k]), 0);

  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="flex flex-col gap-1">
          <CardTitle>Agents · Sales &amp; cash</CardTitle>
          <span className="text-xs text-muted">
            <Link href="/admin/agents" prefetch={false}>
              ← Agents and commission
            </Link>
          </span>
        </div>
        <div className="flex gap-2" role="group" aria-label="Period">
          {PERIODS.map((p) => (
            <Link
              key={p.key}
              prefetch={false}
              href={`/admin/agents/cash?p=${p.key}`}
              aria-current={period === p.key ? "true" : undefined}
              className={cn("inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm font-semibold", period === p.key ? "border-orange bg-orange-tint text-ink hover:text-ink" : "border-line text-muted hover:text-ink")}
            >
              {p.label}
            </Link>
          ))}
        </div>
      </Card>

      <section aria-label="All agents" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,190px),1fr))] gap-3">
        {[
          ["Cash taken in", money(sum("cashIn")), ""],
          ["Cash paid out", money(sum("cashOut")), ""],
          ["Cash agents should hold", money(sum("drawer")), "from this period"],
          ["Winning cash tickets unpaid", money(sum("unpaidAmount")), `${sum("unpaidTickets")} ticket${sum("unpaidTickets") === 1 ? "" : "s"}, any date`],
          ["Agents' balances", money(sum("balance")), "money to sell with"],
          ["New customers", String(sum("customersNew")), "registered by agents"],
        ].map(([k, v, note]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-[20px] font-extrabold">{v}</span>
            {note && <span className="text-[11px] text-muted">{note}</span>}
          </Card>
        ))}
      </section>

      {rows.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted">No agents yet. Make a member an agent in Admin → Agents.</Card>
      ) : (
        rows.map((r) => (
          <Card key={r.agentId} className="flex flex-col gap-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link prefetch={false} href={`/admin/users/${r.agentId}`} className="flex flex-col text-sm font-bold">
                {r.name}
                <span className="text-xs font-normal text-muted">
                  {r.email}
                  {r.lastActive ? ` · last activity ${formatDateTime(r.lastActive)}` : " · no activity yet"}
                </span>
              </Link>
              <span className="flex flex-wrap items-center gap-2">
                {r.disabled && <StatusBadge tone="danger">Suspended</StatusBadge>}
                {r.unpaidTickets > 0 && <StatusBadge tone="warning">{r.unpaidTickets} winning ticket{r.unpaidTickets === 1 ? "" : "s"} unpaid · {money(r.unpaidAmount)}</StatusBadge>}
                <StatusBadge tone="info">Balance {money(r.balance)}</StatusBadge>
              </span>
            </div>
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              <div className="flex flex-col gap-1 rounded-md bg-field px-3 py-2.5">
                <span className="text-xs font-semibold text-muted">Cash taken in</span>
                <span>Customers funded: {money(r.funded)}</span>
                <span>
                  Bets for customers: {r.customerBets} · {money(r.customerStakes)}
                </span>
                <span>
                  Cash tickets sold: {r.ticketsSold} · {money(r.ticketStakes)}
                </span>
                <strong>Total {money(r.cashIn)}</strong>
              </div>
              <div className="flex flex-col gap-1 rounded-md bg-field px-3 py-2.5">
                <span className="text-xs font-semibold text-muted">Cash paid out</span>
                <span>Withdrawals collected: {money(r.cashPaidOut)}</span>
                <span>
                  Cash tickets paid: {r.ticketsPaidOut} · {money(r.ticketPayouts)}
                </span>
                <strong>Total {money(r.cashOut)}</strong>
              </div>
              <div className={cn("flex flex-col gap-1 rounded-md px-3 py-2.5", r.drawer < 0 ? "bg-danger-tint" : "bg-success-tint")}>
                <span className="text-xs font-semibold text-muted">Should be holding</span>
                <strong className={cn("text-xl", r.drawer < 0 ? "text-danger" : "text-success")}>{r.drawer < 0 ? `−${money(-r.drawer)}` : money(r.drawer)}</strong>
                <span className="text-xs text-muted">Cash in minus cash out for this period. {r.customersNew} new customer{r.customersNew === 1 ? "" : "s"}.</span>
              </div>
            </div>
          </Card>
        ))
      )}
      <p className="m-0 text-xs leading-relaxed text-muted">
        &quot;Should be holding&quot; assumes every naira the agent recorded was taken or paid in cash at the counter. Compare it with what the agent hands over. Unpaid winning cash
        tickets are owed to whoever holds the ticket; the agent pays them from their balance when the customer brings the ticket.
      </p>
    </>
  );
}
