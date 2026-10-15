import type { Metadata } from "next";
import Link from "next/link";
import { ResellerRequest } from "@/components/dashboard/ResellerRequest";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatMoney } from "@/lib/format";
import { clockNow } from "@/lib/virtual";
import { tableName } from "@/server/appwrite";
import { requireUser } from "@/server/auth";
import { apiAccount } from "@/server/apiplatform";
import { getSettings } from "@/server/settings";
import { sql } from "@/server/sql";
import { VtuStoreAdmin } from "@/components/dashboard/VtuStoreAdmin";
import { myStore, storeOrders } from "@/server/vtustore";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "Reseller" };
export const dynamic = "force-dynamic";
const money = (k: number) => formatMoney(k / 100);

/** Resellers (VTU shops, POS agents, apps): cheaper airtime and data, higher limits, and the Bills API. */
export default async function ResellerPage() {
  const user = await requireUser();
  const [account, cfg] = await Promise.all([apiAccount(user.id), getSettings()]);
  const since = new Date(clockNow() - 30 * 86_400_000).toISOString();
  const stats = account.bills
    ? (
        await sql<{ n: number; face: number; paid: number }>(
          `SELECT COUNT(*)::int AS n, COALESCE(SUM(amount), 0)::bigint AS face, COALESCE(SUM(COALESCE(charged, amount)), 0)::bigint AS paid
             FROM ${tableName("bill_payments")} WHERE user_id = $1 AND status = 'delivered' AND created_at > $2`,
          [user.id, since],
        )
      ).rows[0]
    : null;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Reseller</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Run a VTU business, a POS stand or an app? Approved resellers buy airtime and data for {cfg.resellerDiscountPct}% less than face value, get higher limits, and can sell through our Bills API.
        </p>
      </div>
      {account.bills ? (
        <>
          <section className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3">
            {[
              ["Your discount", `${cfg.resellerDiscountPct}% on airtime and data`],
              ["Per payment / per day", `${money(account.billsMax)} / ${money(account.billsDaily)}`],
              ["Sales, last 30 days", `${stats?.n ?? 0} · ${money(Number(stats?.face ?? 0))}`],
              ["You saved, 30 days", money(Number(stats?.face ?? 0) - Number(stats?.paid ?? 0))],
            ].map(([k, v]) => (
              <Card key={k} className="flex flex-col gap-1 p-4">
                <span className="text-xs text-muted">{k}</span>
                <span className="text-lg font-extrabold">{v}</span>
              </Card>
            ))}
          </section>
          <VtuStoreAdmin store={await myStore(user.id)} orders={await storeOrders(user.id)} active={Boolean(account.subs.vtustore?.active)} siteUrl={site.url} />
          <Card className="flex flex-col gap-2 p-5 text-sm text-body">
            <CardTitle>How to sell</CardTitle>
            <p className="m-0">
              <strong>On the site:</strong> use <Link href="/dashboard/bills">Pay Bills</Link> for your customers: your reseller price is taken from your wallet automatically.
            </p>
            <p className="m-0">
              <strong>From your own app or website:</strong> create a key in <Link href="/dashboard/developer">Developer API</Link> and use the Bills API (<Link href="/developers">docs</Link>).
            </p>
          </Card>
        </>
      ) : (
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Become a reseller</CardTitle>
          <p className="m-0 text-sm text-body">Tell us your business name. We check every business first (KYC or company papers), then switch your reseller prices on and send you a notification.</p>
          <ResellerRequest company={account.company ?? ""} />
        </Card>
      )}
    </>
  );
}
