import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { AgentLeaderboard } from "@/components/AgentLeaderboard";
import { ShareReferral } from "@/components/dashboard/ShareReferral";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatMoney } from "@/lib/format";
import { agentLeaderboard, agentMonth, dayOf, periodLabel, periodOf } from "@/server/agents";
import { get } from "@/server/appwrite";
import { requireAgent } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { shopDays } from "@/server/shop";
import { RoyalInventraAd } from "@/components/RoyalInventraAd";

export const metadata: Metadata = { title: "Overview" };
const naira = (kobo: number) => formatMoney(kobo / 100);

export default async function AgentHomePage() {
  const agent = await requireAgent();
  const [me, cfg, h, days] = await Promise.all([get<{ agent_bps: number | null; agent_sales_bps: number | null }>("users", agent.id), getSettings(), headers(), shopDays(agent.id, 2)]);
  const ranks = await agentLeaderboard(periodOf(), cfg.realBetting ? "real" : "demo");
  const month = await agentMonth(agent.id, periodOf(), me?.agent_bps ?? 0, me?.agent_sales_bps ?? 0);
  const today = dayOf();
  const t = days.find((d) => d.day === today);
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const link = `${proto}://${host}/sign-up?ref=${encodeURIComponent(agent.referralCode)}`;

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Today at your counter</h1>
      <section aria-label="Today" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3">
        {[
          ["Bets placed", String(t?.bets ?? 0), `staked ${naira(t?.staked ?? 0)}`],
          ["Winnings paid to you", naira(t?.won ?? 0), "from your counter bets"],
          ["Sent to customers", naira(t?.funded ?? 0), "cash you took in"],
          ["Cash paid out", naira(t?.cashPaid ?? 0), "cash codes you accepted"],
          [`Commission, ${periodLabel(month.period)}`, naira(month.total), `${month.players} customer${month.players === 1 ? "" : "s"}`],
        ].map(([k, v, note]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-xl font-extrabold">{v}</span>
            <span className="text-xs text-muted">{note}</span>
          </Card>
        ))}
      </section>

      <section aria-label="What do you want to do" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,230px),1fr))] gap-3">
        {[
          ["/agent/customers", "Register or fund a customer", "Open an account at the counter, or add the cash a customer paid you to their wallet."],
          ["/agent/cash", "Pay a customer cash", "The customer shows you a cash code. Accept it here, then pay them."],
          ["/agent/bet", "Place a bet for a customer", "Take the stake in cash and place the bet into the customer's own account. Winnings go to their wallet."],
          ["/agent/sales", "Sales and tickets", "Your counter bets day by day, with a ticket to print for each one."],
        ].map(([href, title, body]) => (
          <Link key={href} prefetch={false} href={href!} className="flex flex-col gap-1.5 rounded-lg border border-line bg-card p-5 text-ink hover:border-orange hover:text-ink">
            <span className="text-base font-bold">{title} →</span>
            <span className="text-sm leading-relaxed text-body">{body}</span>
          </Link>
        ))}
      </section>

      <AgentLeaderboard ranks={ranks} period={periodLabel(periodOf())} meId={agent.id} demo={!cfg.realBetting} />

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,360px),1fr))] items-start gap-4">
        <ShareReferral code={agent.referralCode} link={link} reward="" note="Everyone who signs up with your link or code becomes your customer, the same as one you register at the counter." />
        <Card className="flex flex-col gap-2 p-5 text-sm leading-relaxed text-body">
          <CardTitle>Your rules</CardTitle>
          <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5">
            <li>Your balance is your float. Funding a customer takes it out of your balance; accepting a cash code adds to it.</li>
            <li>
              You can send or pay out up to {formatMoney(cfg.agentMaxTransfer)} at a time, and send up to {formatMoney(cfg.agentDailyTransfer)} to customers in 24 hours.
            </li>
            <li>You can only fund and pay your own customers.</li>
            <li>Never pay cash before the screen says a code was accepted. A wrong payout is your loss.</li>
            <li>Only serve people aged 18 or over. Don&apos;t take bets from anyone who seems to be betting more than they can afford.</li>
          </ul>
        </Card>
      </div>
      {/* Agents run shops: Royal Inventra helps them count stock and track sales. */}
      <RoyalInventraAd compact />
    </>
  );
}
