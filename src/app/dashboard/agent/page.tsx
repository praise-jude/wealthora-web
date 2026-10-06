import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AgentApply } from "@/components/dashboard/AgentApply";
import { Card, CardTitle } from "@/components/ui/Card";
import { count, Q } from "@/server/appwrite";
import { requireUser } from "@/server/auth";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Agent Portal" };

/** Agents are sent to the Agent area (/agent). Everyone else sees how it works and can apply. */
export default async function AgentPortalPage() {
  const user = await requireUser();
  if (user.agent) redirect("/agent");
  const [cfg, applied] = await Promise.all([getSettings(), count("support_tickets", [Q.equal("user_id", user.id), Q.equal("subject", "Agent application"), Q.notEqual("status", "closed")])]);

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Agent Portal</h1>
      <Card className="flex flex-col gap-3 p-[22px] text-sm leading-relaxed text-body">
        <CardTitle>Run a Wealthora Bet counter and earn commission</CardTitle>
        <p className="m-0 max-w-3xl">
          Agents serve customers in person. You register customers, take their cash and fund their wallets from your own balance, place bets for walk-in customers, and pay out cash. Every month you earn a share of the net revenue from your
          customers. New agents usually start at {cfg.agentRate}%.
        </p>
        <ul className="m-0 flex max-w-3xl list-disc flex-col gap-1 pl-5">
          <li>You get your own Agent area with your balance, customers, daily sales and commission.</li>
          <li>Your balance is your float: you top it up yourself, and it goes up and down as you fund customers and pay out cash.</li>
          <li>A month where your customers won more than they staked pays no commission, and nothing is carried over.</li>
          <li>Only serve people aged 18 or over. Accounts you open or control for yourself don&apos;t count and can get you removed.</li>
        </ul>
      </Card>
      <Card className="flex flex-col gap-4 p-[22px]">
        <CardTitle>Apply</CardTitle>
        {applied > 0 ? (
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
