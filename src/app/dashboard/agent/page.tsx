import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AgentApply } from "@/components/dashboard/AgentApply";
import { ShareReferral } from "@/components/dashboard/ShareReferral";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDayLabel, formatMoney } from "@/lib/format";
import { agentMonth, agentPlayers, periodLabel, periodOf, previousPeriod } from "@/server/agents";
import { count, get, listAll, Q } from "@/server/appwrite";
import { requireUser } from "@/server/auth";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Agent Portal" };

const naira = (kobo: number) => formatMoney(kobo / 100);
const signed = (kobo: number) => (kobo < 0 ? `−${naira(-kobo)}` : naira(kobo));
/** "Adaeze Okafor" → "Adaeze O." Agents see who joined, not full names. */
const shortName = (n: string) => {
  const p = n.trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1]![0]}.` : (p[0] ?? "Member");
};

export default async function AgentPortalPage() {
  const user = await requireUser();
  const [me, cfg, h] = await Promise.all([get<{ agent: boolean | null; agent_bps: number | null }>("users", user.id), getSettings(), headers()]);
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const link = `${proto}://${host}/sign-up?ref=${encodeURIComponent(user.referralCode)}`;

  if (!me?.agent) {
    const applied = (await count("support_tickets", [Q.equal("user_id", user.id), Q.equal("subject", "Agent application"), Q.notEqual("status", "closed")])) > 0;
    return (
      <>
        <h1 className="m-0 text-2xl font-extrabold">Agent Portal</h1>
        <Card className="flex flex-col gap-3 p-[22px] text-sm leading-relaxed text-body">
          <CardTitle>Earn commission as a Wealthora Bet agent</CardTitle>
          <p className="m-0 max-w-3xl">
            Agents bring new members to Wealthora Bet and earn a share of the net revenue from them every month: their real-money stakes, less what is paid back to them. Commission is paid into your Funding wallet after each month ends. New
            agents usually start at {cfg.agentRate}%.
          </p>
          <ul className="m-0 flex max-w-3xl list-disc flex-col gap-1 pl-5">
            <li>You get a personal sign-up link. Anyone who joins with it counts as your member.</li>
            <li>This portal shows your members, what they staked and your commission, month by month.</li>
            <li>A month where your members won more than they staked pays nothing, and nothing is carried over.</li>
            <li>Only invite people aged 18 or over. Accounts you open or control yourself don&apos;t count and can get you removed.</li>
          </ul>
        </Card>
        <Card className="flex flex-col gap-4 p-[22px]">
          <CardTitle>Apply</CardTitle>
          {applied ? (
            <p className="m-0 text-sm text-body">
              We have your application. We&apos;ll reply under <Link href="/dashboard/support">Support</Link>.
            </p>
          ) : (
            <AgentApply />
          )}
        </Card>
      </>
    );
  }

  const bps = me.agent_bps ?? 0;
  const now = periodOf();
  const last = previousPeriod(now);
  const [cur, prev, players, paid] = await Promise.all([
    agentMonth(user.id, now, bps),
    agentMonth(user.id, last, bps),
    agentPlayers(user.id, now),
    listAll<{ period: string; amount: number; net: number; players: number }>("agent_payouts", [Q.equal("agent_id", user.id), Q.desc("period")]),
  ]);
  const totalPaid = paid.reduce((s, p) => s + p.amount, 0);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-2xl font-extrabold">Agent Portal</h1>
        <StatusBadge tone="info">{bps / 100}% of net revenue</StatusBadge>
      </div>

      <section aria-label="Your numbers" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,190px),1fr))] gap-3">
        {[
          ["Members you brought", String(cur.players), `${cur.active} bet this month`],
          [`Commission, ${periodLabel(now)} so far`, naira(cur.commission), `net revenue ${signed(cur.net)}`],
          [`Commission, ${periodLabel(last)}`, naira(prev.commission), prev.paid ? "paid to your wallet" : prev.commission > 0 ? "waiting to be paid" : "nothing to pay"],
          ["Paid to you, all time", naira(totalPaid), `${paid.length} month${paid.length === 1 ? "" : "s"}`],
        ].map(([k, v, note]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-xl font-extrabold">{v}</span>
            <span className="text-xs text-muted">{note}</span>
          </Card>
        ))}
      </section>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,360px),1fr))] items-start gap-4">
        <ShareReferral code={user.referralCode} link={link} reward="" note={`Everyone who signs up with your link or code becomes your member. You earn ${bps / 100}% of the net revenue from their bets, every month.`} />
        <Card className="flex flex-col gap-2 p-5 text-sm leading-relaxed text-body">
          <CardTitle>How your commission works</CardTitle>
          <p className="m-0">
            You earn {bps / 100}% of the net revenue from your members: their real-money stakes, less everything paid back to them, on bets settled in the month. Free bets we give them count as a cost.
          </p>
          <p className="m-0">It is paid into your Funding wallet after the month ends, and you can withdraw it like any other balance. A month that ends below zero pays nothing and is not carried over.</p>
          <p className="m-0 text-xs text-muted">Only invite people aged 18 or over. Accounts you open or control yourself don&apos;t count.</p>
        </Card>
      </div>

      <Card className="flex flex-col gap-1 p-5">
        <CardTitle className="mb-2">Your members · {periodLabel(now)}</CardTitle>
        {players.length === 0 ? (
          <p className="m-0 py-4 text-sm text-muted">No one has joined with your link yet. Share it to get started.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {players.slice(0, 200).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft py-3 text-sm first:border-t-0">
                <div className="flex min-w-0 flex-1 basis-40 flex-col">
                  <span className="truncate font-semibold">{shortName(p.name)}</span>
                  <span className="text-xs text-muted">Joined {formatDayLabel(p.joinedAt)}</span>
                </div>
                <span className="text-xs text-muted">{p.bets === 0 ? "No settled bets this month" : `${p.bets} bet${p.bets === 1 ? "" : "s"} · staked ${naira(p.staked)} · paid back ${naira(p.paidOut)}`}</span>
                <span className={`font-bold tabular-nums ${p.net < 0 ? "text-danger" : p.net > 0 ? "text-success" : "text-muted"}`}>{signed(p.net)}</span>
              </li>
            ))}
          </ul>
        )}
        {players.length > 200 && <p className="m-0 pt-2 text-xs text-muted">Showing your 200 newest members of {players.length}.</p>}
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
                    {p.players} member{p.players === 1 ? "" : "s"} · net {signed(p.net)}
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
