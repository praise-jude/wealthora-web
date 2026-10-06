import type { Metadata } from "next";
import { PayCashForm } from "@/components/agent/AgentForms";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatDateTime, formatMoney } from "@/lib/format";
import { getMany } from "@/server/appwrite";
import { requireAgent } from "@/server/auth";
import { cashPaidBy } from "@/server/shop";

export const metadata: Metadata = { title: "Pay cash" };

export default async function AgentCashPage() {
  const agent = await requireAgent();
  const paid = await cashPaidBy(agent.id);
  const users = await getMany<{ name: string }>("users", paid.map((p) => p.userId));
  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Pay a customer cash</h1>
      <Card className="flex flex-col gap-4 p-5">
        <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-sm leading-relaxed text-body">
          <li>The customer opens Wallet on their phone, chooses &quot;Collect cash from my agent&quot; and enters the amount. That amount is held from their wallet.</li>
          <li>They show you the 8-digit code. Enter it here with their phone number or email.</li>
          <li>When the code is accepted, the amount is added to your balance. Pay them that amount in cash.</li>
        </ol>
        <PayCashForm />
      </Card>
      <Card className="flex flex-col gap-1 p-5">
        <CardTitle className="mb-2">Cash you have paid out</CardTitle>
        {paid.length === 0 ? (
          <p className="m-0 py-4 text-sm text-muted">Nothing yet.</p>
        ) : (
          <ul className="m-0 list-none p-0 text-sm">
            {paid.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-3 border-t border-line-soft py-2.5 first:border-t-0">
                <span>
                  {users.get(p.userId)?.name ?? "Customer"} <span className="ml-2 text-xs text-muted">{formatDateTime(p.paidAt)}</span>
                </span>
                <span className="font-bold tabular-nums">{formatMoney(p.amount / 100, "NGN", 2)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
