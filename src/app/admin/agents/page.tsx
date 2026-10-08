import type { Metadata } from "next";
import Link from "next/link";
import { AgentForm, PayAgentButton } from "@/components/admin/AgentsAdmin";
import { AgentLeaderboard } from "@/components/AgentLeaderboard";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/format";
import { agentLeaderboard, agentMonth, periodLabel, periodOf, previousPeriod } from "@/server/agents";
import { listAll, Q } from "@/server/appwrite";
import { requireAdmin } from "@/server/auth";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Agents" };

const money = (kobo: number) => formatMoney(kobo / 100);

export default async function AdminAgentsPage() {
  await requireAdmin("rewards.manage");
  const cfg = await getSettings();
  const agents = await listAll<{ name: string; email: string; referral_code: string; agent_bps: number | null; agent_sales_bps: number | null; disabled: boolean | null }>("users", [Q.equal("agent", true), Q.asc("created_at")]);
  const now = periodOf();
  const last = previousPeriod(now);
  const rows = await Promise.all(agents.map(async (a) => ({ a, cur: await agentMonth(a.$id, now, a.agent_bps ?? 0, a.agent_sales_bps ?? 0), prev: await agentMonth(a.$id, last, a.agent_bps ?? 0, a.agent_sales_bps ?? 0) })));
  const due = rows.filter((r) => !r.prev.paid).reduce((s, r) => s + r.prev.total, 0);
  const ranks = await agentLeaderboard(now, cfg.realBetting ? "real" : "demo");

  return (
    <>
      <Link prefetch={false} href="/admin/agents/cash" className="flex items-center justify-between gap-3 rounded-lg border border-orange/40 bg-orange-tint px-5 py-4 text-sm font-bold no-underline">
        <span>
          Sales &amp; cash
          <span className="block text-xs font-normal text-muted">What each agent took in, paid out, should be holding, and still owes on winning cash tickets.</span>
        </span>
        <span aria-hidden>→</span>
      </Link>
      <Card className="flex flex-col gap-2 p-5">
        <CardTitle>How agents are paid</CardTitle>
        <p className="m-0 max-w-3xl text-sm leading-relaxed text-body">
          An agent earns a share of the net revenue from the members who joined with their referral link: real-money stakes, less everything paid back, on bets settled in the month. A month that ends in a loss for you pays nothing and is not
          carried forward. An agent can also be given a small commission on the stakes of bets they place at their own counter (only bets at total odds of 1.50 or more count; keep the rate below your margin on the odds). Commission is paid into the agent&apos;s Funding wallet once the month has ended, and each month can be paid only once. Members who joined with their link before they became an agent count too.
        </p>
      </Card>

      <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        {[
          ["Agents", String(agents.length)],
          [`Commission due for ${periodLabel(last)}`, money(due)],
          ["Rate for new agents", `${cfg.agentRate}%`],
        ].map(([k, v]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-[22px] font-extrabold">{v}</span>
          </Card>
        ))}
      </section>

      <AgentLeaderboard ranks={ranks} period={periodLabel(now)} admin demo={!cfg.realBetting} />

      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Add or change an agent</CardTitle>
        <AgentForm defaultRate={cfg.agentRate} />
      </Card>

      <Card className="flex flex-col p-5">
        <CardTitle className="mb-2">Agents</CardTitle>
        {rows.length === 0 ? (
          <p className="m-0 py-6 text-center text-sm text-muted">No agents yet. Add the first one above using their account email.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {rows.map(({ a, cur, prev }) => (
              <li key={a.$id} className="flex flex-col gap-2.5 border-t border-line-soft py-4 first:border-t-0">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                  <Link prefetch={false} href={`/admin/users/${a.$id}`} className="min-w-0 flex-1 basis-56 truncate text-sm font-bold">
                    {a.name}
                    <span className="block truncate text-xs font-normal text-muted">
                      {a.email} · code {a.referral_code}
                    </span>
                  </Link>
                  <span className="text-xs text-muted">
                    {cur.players} member{cur.players === 1 ? "" : "s"} referred
                  </span>
                  <StatusBadge tone="info">{(a.agent_bps ?? 0) / 100}% of net{a.agent_sales_bps ? ` · ${a.agent_sales_bps / 100}% of counter stakes` : ""}</StatusBadge>
                  {a.disabled && <StatusBadge tone="danger">Suspended</StatusBadge>}
                </div>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-2 text-[13px]">
                  {[
                    { m: prev, title: periodLabel(last), closed: true },
                    { m: cur, title: `${periodLabel(now)} so far`, closed: false },
                  ].map(({ m, title, closed }) => (
                    <div key={title} className="flex flex-col gap-1 rounded-md bg-field px-3 py-2.5">
                      <span className="text-xs font-semibold text-muted">{title}</span>
                      <span>
                        {m.active} active · staked {money(m.staked)} · paid back {money(m.paidOut)}
                      </span>
                      <span className="font-bold">
                        Net {m.net < 0 ? `−${money(-m.net)}` : money(m.net)} → commission {money(m.commission)}
                      </span>
                      {m.salesBps > 0 && (
                        <span>
                          Counter stakes {money(m.shopStaked)} → {money(m.salesCommission)} · total <strong>{money(m.total)}</strong>
                        </span>
                      )}
                      {closed &&
                        (m.paid ? (
                          <span className="text-xs font-semibold text-success">Paid</span>
                        ) : m.total > 0 && !a.disabled ? (
                          <PayAgentButton agentId={a.$id} period={m.period} amount={money(m.total)} month={title} />
                        ) : (
                          <span className="text-xs text-muted">Nothing to pay</span>
                        ))}
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
