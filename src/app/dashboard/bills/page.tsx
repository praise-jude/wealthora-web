import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BillsForm } from "@/components/dashboard/BillsForm";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { realBalance } from "@/server/betting";
import { billServices, billsEnabled, myBills, sweepBills } from "@/server/bills";
import { gameOff } from "@/server/gamecontrols";
import { idPrices } from "@/server/idservice";

export const metadata: Metadata = { title: "Airtime & Bills" };
export const dynamic = "force-dynamic";
const money = (kobo: number) => formatMoney(kobo / 100, "NGN", 2);

export default async function BillsPage() {
  const user = await requireUser();
  if (await gameOff("bills")) redirect("/dashboard/wallet");
  await sweepBills().catch(() => 0);
  const [balance, bills, idOn] = await Promise.all([realBalance(user.id), myBills(user.id), idPrices().then((p) => Object.keys(p).length > 0)]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Airtime & Bills</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Top up airtime and data, renew DStv, GOtv or StarTimes, and buy electricity straight from your Wealthora wallet. If a payment fails, the money comes straight back.
        </p>
      </div>
      {idOn && (
        <Link prefetch={false} href="/dashboard/verify-id" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange/40 bg-orange-tint px-4 py-3 text-sm text-ink no-underline hover:border-orange">
          <span>
            <strong>New: ID Verification.</strong> Verify a NIN, BVN, phone number or CAC business and print the report.
          </span>
          <span className="font-bold text-orange">Verify an ID →</span>
        </Link>
      )}
      {!billsEnabled() ? (
        <Card className="p-5 text-sm text-muted">Airtime and bills are coming soon. Check back shortly.</Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
          <BillsForm services={billServices()} balance={balance} phone={user.phone ?? ""} />
          <Card className="flex flex-col gap-3 self-start p-5">
            <CardTitle>Recent payments</CardTitle>
            {bills.length === 0 ? (
              <p className="m-0 text-sm text-muted">Your payments will show here.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {bills.map((b) => (
                  <li key={b.id} className="flex flex-col gap-1 rounded-md bg-field px-3 py-2 text-sm">
                    <span className="flex items-center justify-between gap-2">
                      <strong>{b.service}</strong>
                      <StatusBadge tone={b.status === "delivered" ? "success" : b.status === "refunded" ? "danger" : "warning"}>
                        {b.status === "delivered" ? "Done" : b.status === "refunded" ? "Refunded" : "Processing"}
                      </StatusBadge>
                    </span>
                    <span className="text-xs text-muted">
                      {b.target} · {money(b.amount)} · {formatDateTime(b.createdAt)}
                    </span>
                    {b.token && <span className="break-all font-mono text-xs">Token: {b.token}</span>}
                    {b.status === "delivered" && (
                      <Link prefetch={false} href={`/dashboard/bills/receipt/${b.id}`} className="w-fit text-xs font-bold text-orange">
                        Print receipt
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
