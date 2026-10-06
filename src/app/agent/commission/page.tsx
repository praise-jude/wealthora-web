import type { Metadata } from "next";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDayLabel, formatMoney } from "@/lib/format";
import { agentMonth, agentPlayers, periodLabel, periodOf, previousPeriod } from "@/server/agents";
import { get, listAll, Q } from "@/server/appwrite";
import { requireAgent } from "@/server/auth";

export const metadata: Metadata = { title: "Commission" };

const naira = (kobo: number) => formatMoney(kobo / 100);
const signed = (kobo: number) => (kobo < 0 ? `−${naira(-kobo)}` : naira(kobo));

export default async function AgentCommissionPage() {
  const agent = await requireAgent();
  const me = await get<{ agent_bps: number | null; agent_sales_bps: number | null }>("users", agent.id);
  const bps = me?.agent_bps ?? 0;
  const salesBps = me?.agent_sales_bps ?? 0;
  const now = periodOf();
  const last = previousPeriod(now);
  const [cur, prev, players, paid] = await Promise.all([
    agentMonth(agent.id, now, bps, salesBps),
    agentMonth(agent.id, last, bps, salesBps),
    agentPlayers(agent.id, now),
    listAll<{ period: string; amount: number; net: number; players: number }>("agent_payouts", [Q.equal("agent_id", agent.id), Q.desc("period")]),
  ]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-2xl font-extrabold">Commission</h1>
        <StatusBadge tone="info">
          {bps / 100}% of net revenue{salesBps ? ` · ${salesBps / 100}% of counter stakes` : ""}
        </StatusBadge>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-3 text-sm">
        {[
          { m: cur, title: `${periodLabel(now)} so far`, closed: false },
          { m: prev, title: periodLabel(last), closed: true },
        ].map(({ m, title, closed }) => (
          <Card key={title} className="flex flex-col gap-1.5 p-5">
            <span className="text-xs font-semibold text-muted">{title}</span>
            <span className="text-2xl font-extrabold">{naira(m.total)}</span>
            <span className="text-xs text-muted">
              {m.active} of {m.players} customers bet · staked {naira(m.staked)} · paid back {naira(m.paidOut)} · net {signed(m.net)} → {naira(m.commission)}
            </span>
            {m.salesBps > 0 && (
              <span className="text-xs text-muted">
                Counter stakes that count {naira(m.shopStaked)} → {naira(m.salesCommission)}
              </span>
            )}
            {closed && <span className="text-xs font-semibold">{m.paid ? "Paid to your balance" : m.total > 0 ? "Waiting to be paid" : "Nothing to pay"}</span>}
          </Card>
        ))}
      </div>

      <Card className="flex flex-col gap-2 p-5 text-sm leading-relaxed text-body">
        <CardTitle>How it is worked out</CardTitle>
        <p className="m-0">
          You earn {bps / 100}% of the net revenue from your customers: their real-money stakes, less everything paid back to them, on bets settled in the month. Free bets given to them count as a cost.
          {salesBps > 0 ? ` You also earn ${salesBps / 100}% of the stakes on bets you place from your own balance at the counter, for bets at total odds of 1.50 or more that have been settled as won or lost.` : ""}
        </p>
        <p className="m-0">It is paid into your balance after the month ends. A month where your customers won more than they staked pays nothing for that part and is not carried over.</p>
      </Card>

      <Card className="flex flex-col gap-1 p-5">
        <CardTitle className="mb-2">Your customers · {periodLabel(now)}</CardTitle>
        {players.length === 0 ? (
          <p className="m-0 py-4 text-sm text-muted">No customers yet.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {players.slice(0, 200).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft py-3 text-sm first:border-t-0">
                <div className="flex min-w-0 flex-1 basis-40 flex-col">
                  <span className="truncate font-semibold">{p.name}</span>
                  <span className="text-xs text-muted">Joined {formatDayLabel(p.joinedAt)}</span>
                </div>
                <span className="text-xs text-muted">{p.bets === 0 ? "No settled bets this month" : `${p.bets} bet${p.bets === 1 ? "" : "s"} · staked ${naira(p.staked)} · paid back ${naira(p.paidOut)}`}</span>
                <span className={`font-bold tabular-nums ${p.net < 0 ? "text-danger" : p.net > 0 ? "text-success" : "text-muted"}`}>{signed(p.net)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-1 p-5">
        <CardTitle className="mb-2">Payouts</CardTitle>
        {paid.length === 0 ? (
          <p className="m-0 py-4 text-sm text-muted">No commission has been paid yet. Each month is paid after it ends.</p>
        ) : (
          <ul className="m-0 list-none p-0 text-sm">
            {paid.map((p) => (
              <li key={p.$id} className="flex flex-wrap justify-between gap-3 border-t border-line-soft py-2.5 first:border-t-0">
                <span>
                  {periodLabel(p.period)}
                  <span className="ml-2 text-xs text-muted">
                    {p.players} customer{p.players === 1 ? "" : "s"} · net {signed(p.net)}
                  </span>
                </span>
                <span className="font-bold text-success">{naira(p.amount)} paid</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
