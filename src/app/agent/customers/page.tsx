import type { Metadata } from "next";
import { FundCustomerForm, RegisterCustomerForm } from "@/components/agent/AgentForms";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDayLabel, formatMoney } from "@/lib/format";
import { displayPhone } from "@/lib/phone";
import { requireAgent } from "@/server/auth";
import { listCustomers } from "@/server/shop";

export const metadata: Metadata = { title: "Customers" };

export default async function AgentCustomersPage() {
  const agent = await requireAgent();
  const customers = await listCustomers(agent.id);
  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Customers</h1>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,400px),1fr))] items-start gap-4">
        <Card className="flex flex-col gap-4 p-5">
          <CardTitle>Fund a customer</CardTitle>
          <p className="m-0 text-sm leading-relaxed text-body">The customer pays you cash. You send the same amount from your balance to their wallet, and they can bet with it at once.</p>
          <FundCustomerForm />
        </Card>
        <Card className="flex flex-col gap-4 p-5">
          <CardTitle>Register a new customer</CardTitle>
          <p className="m-0 text-sm leading-relaxed text-body">Opens an account linked to you. You get a temporary password to give them.</p>
          <RegisterCustomerForm />
        </Card>
      </div>
      <Card className="flex flex-col gap-1 p-5">
        <CardTitle className="mb-2">
          Your customers <span className="font-normal text-muted">({customers.length})</span>
        </CardTitle>
        {customers.length === 0 ? (
          <p className="m-0 py-4 text-sm text-muted">No customers yet. Register one above, or share your link from the Overview.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {customers.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft py-3 text-sm first:border-t-0">
                <div className="flex min-w-0 flex-1 basis-52 flex-col">
                  <span className="truncate font-semibold">{c.name}</span>
                  <span className="truncate text-xs text-muted">
                    {c.phone ? displayPhone(c.phone) : "No phone"} · {c.email} · joined {formatDayLabel(c.joinedAt)}
                  </span>
                </div>
                {c.registeredByMe && <StatusBadge tone="neutral">Registered by you</StatusBadge>}
                <span className="font-bold tabular-nums">{formatMoney(c.balance / 100, "NGN", 2)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
