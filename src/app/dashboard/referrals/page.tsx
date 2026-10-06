import type { Metadata } from "next";
import { headers } from "next/headers";
import { ShareReferral } from "@/components/dashboard/ShareReferral";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { myReferrals } from "@/server/queries/memberRewards";
import { agentMonth, periodLabel, periodOf, previousPeriod } from "@/server/agents";
import { get, listAll, Q } from "@/server/appwrite";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Referrals" };

export default async function ReferralsPage() {
  const user = await requireUser();
  const [r, cfg, h] = await Promise.all([myReferrals(user.id), getSettings(), headers()]);
  // Build the link from the address the member is actually using, so it is right on any domain.
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const link = `${proto}://${host}/sign-up?ref=${encodeURIComponent(user.referralCode)}`;

  // Agents also see their commission numbers.
  const me = await get<{ agent: boolean | null; agent_bps: number | null }>("users", user.id);
  const agent = me?.agent
    ? {
        bps: me.agent_bps ?? 0,
        now: await agentMonth(user.id, periodOf(), me.agent_bps ?? 0),
        last: await agentMonth(user.id, previousPeriod(), me.agent_bps ?? 0),
        paid: await listAll<{ period: string; amount: number }>("agent_payouts", [Q.equal("agent_id", user.id), Q.desc("period")]),
      }
    : null;
  const naira = (kobo: number) => formatMoney(kobo / 100);

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Referrals</h1>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,360px),1fr))] items-start gap-4">
        <ShareReferral code={user.referralCode} link={link} reward={formatMoney(cfg.referralReward)} />

        <div className="flex flex-col gap-4">
          <section aria-label="Your numbers" className="grid grid-cols-2 gap-3">
            {[
              ["Joined with your link", String(r.joined)],
              ["Verified", String(r.verified)],
              ["Rewards paid", String(r.rewarded)],
              ["Earned", formatMoney(r.earned)],
            ].map(([k, v]) => (
              <Card key={k} className="flex flex-col gap-1 p-4">
                <span className="text-xs text-muted">{k}</span>
                <span className="text-xl font-extrabold">{v}</span>
              </Card>
            ))}
          </section>
          <Card className="flex flex-col gap-2 p-5 text-sm text-body">
            <CardTitle>How it works</CardTitle>
            <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 leading-relaxed">
              <li>Send your link to a friend.</li>
              <li>They sign up and verify their identity.</li>
              <li>They make their first deposit of {formatMoney(cfg.cardMin)} or more.</li>
              <li>{formatMoney(cfg.referralReward)} lands in your Reward wallet, once per friend.</li>
            </ol>
            <p className="m-0 text-xs text-muted">Referring yourself or accounts you control is not allowed and may lead to rewards being reversed and the account suspended.</p>
          </Card>
        </div>
      </div>

      {agent && (
        <Card className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Agent commission</CardTitle>
            <StatusBadge tone="info">{agent.bps / 100}% of net revenue</StatusBadge>
          </div>
          <p className="m-0 max-w-3xl text-sm leading-relaxed text-body">
            You earn {agent.bps / 100}% of the net revenue from the members you referred: their real-money stakes, less what was paid back to them, on bets settled in the month. It is paid into your Funding wallet after each month ends. A month
            where your members won more than they staked pays nothing.
          </p>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-3 text-sm">
            {[
              { m: agent.now, title: `${periodLabel(agent.now.period)} so far` },
              { m: agent.last, title: periodLabel(agent.last.period) },
            ].map(({ m, title }) => (
              <div key={title} className="flex flex-col gap-1 rounded-md bg-field px-4 py-3">
                <span className="text-xs font-semibold text-muted">{title}</span>
                <span className="text-xl font-extrabold">{naira(m.commission)}</span>
                <span className="text-xs text-muted">
                  {m.active} of {m.players} members bet · staked {naira(m.staked)} · paid back {naira(m.paidOut)}
                  {m.paid ? " · paid to you" : ""}
                </span>
              </div>
            ))}
          </div>
          {agent.paid.length > 0 && (
            <ul className="m-0 list-none p-0 text-sm">
              {agent.paid.slice(0, 12).map((p) => (
                <li key={p.$id} className="flex justify-between gap-3 border-t border-line-soft py-2 first:border-t-0">
                  <span>{periodLabel(p.period)}</span>
                  <span className="font-bold text-success">{naira(p.amount)} paid</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card className="flex flex-col gap-1 p-5">
        <CardTitle className="mb-2">People you invited</CardTitle>
        {r.list.length === 0 ? (
          <p className="m-0 py-4 text-sm text-muted">No one has joined with your link yet. Share it to get started.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {r.list.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft py-3 first:border-t-0">
                <span className="min-w-0 flex-1 basis-40 truncate text-sm font-semibold">{p.name}</span>
                <span className="text-xs text-muted">Joined {p.joined}</span>
                <StatusBadge tone={p.rewarded ? "success" : p.verified ? "info" : "neutral"}>{p.rewarded ? "Reward paid" : p.verified ? "Verified, waiting for first deposit" : "Signed up"}</StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
