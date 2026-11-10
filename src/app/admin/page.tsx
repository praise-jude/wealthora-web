import Link from "next/link";
import type { ReactNode } from "react";
import { FaCreditCard, FaIdCard, FaMoneyBillTransfer, FaShieldHalved, FaUserCheck } from "react-icons/fa6";
import { MoneyFlowChart } from "@/components/admin/MoneyFlowChart";
import { SystemHealthGrid } from "@/components/admin/SystemHealthGrid";
import { WithdrawalsTable } from "@/components/admin/WithdrawalsTable";
import { Card, CardTitle } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import type { QueueKind } from "@/lib/types";
import { requireAdmin } from "@/server/auth";
import { getAdminOverview } from "@/server/queries/admin";
import { getSettings } from "@/server/settings";
import { can } from "@/server/rbac";
import { TrafficCard } from "@/components/admin/TrafficCard";
import { trafficReport } from "@/server/traffic";
import { DataCostCard } from "@/components/admin/DataCostCard";
import { proThisMonth } from "@/server/tipspro";
import { get } from "@/server/appwrite";
import { paybetaBalance, paybetaEnabled } from "@/server/paybeta";
import { korapayBalance, payoutProvider } from "@/server/payouts";
import { formatMoney } from "@/lib/format";

const queueStyle: Record<QueueKind, { icon: ReactNode; className: string }> = {
  kyc: { icon: <FaIdCard />, className: "bg-blue-tint text-blue dark:text-series-actual" },
  withdrawals: { icon: <FaMoneyBillTransfer />, className: "bg-orange-tint text-orange" },
  fraud: { icon: <FaShieldHalved />, className: "bg-danger-tint text-danger" },
  payments: { icon: <FaCreditCard />, className: "bg-page text-body" },
  approvals: { icon: <FaUserCheck />, className: "bg-success-tint text-success" },
};

export default async function AdminOverviewPage({ searchParams }: PageProps<"/admin">) {
  const admin = await requireAdmin();
  const { days: daysParam } = await searchParams;
  const days = [7, 30, 90].includes(Number(daysParam)) ? Number(daysParam) : 30;
  const money = can(admin.role, "payments.read");
  const [o, traffic, pro, cfg, pb, lowRow, kb] = await Promise.all([
    getAdminOverview(admin, days), trafficReport().catch(() => null), proThisMonth().catch(() => null), getSettings(),
    // The Paybeta wallet pays for members' airtime, data and bills: shown so it can be topped up before it runs out.
    paybetaEnabled() && money ? paybetaBalance().catch(() => null) : Promise.resolve(null),
    get<{ value: string }>("settings", "billsLowBalance").catch(() => null),
    // The Korapay balance pays out withdrawals (and Identity checks).
    money && payoutProvider() === "korapay" ? korapayBalance().catch(() => null) : Promise.resolve(null),
  ]);
  const lowN = lowRow ? Number(lowRow.value) : 10_000;
  const low = (Number.isFinite(lowN) && lowN >= 0 ? lowN : 10_000) * 100;

  return (
    <>
      <section aria-label="Key metrics" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-3">
        {o.metrics.map((m) => (
          <Card key={m.label} className="flex flex-col gap-1.5 p-4">
            <span className="text-xs text-muted">{m.label}</span>
            <span className="text-[22px] font-extrabold">{m.value}</span>
            <span className={cn("text-xs font-semibold", m.negative ? "text-danger" : "text-success")}>{m.delta}</span>
          </Card>
        ))}
        {pb && (
          <Card className="flex flex-col gap-1.5 p-4">
            <span className="text-xs text-muted">Paybeta wallet (bills)</span>
            {pb.ok ? (
              <>
                <span className="text-[22px] font-extrabold">{formatMoney(pb.balanceKobo / 100, "NGN", 2)}</span>
                <span className={cn("text-xs font-semibold", low && pb.balanceKobo < low ? "text-danger" : "text-success")}>
                  {low && pb.balanceKobo < low ? "Low: top up at console.paybeta.ng" : "Enough for members' bills"}
                </span>
              </>
            ) : (
              <span className="text-xs font-semibold text-danger">Paybeta didn&apos;t answer: {pb.error.slice(0, 60)}</span>
            )}
          </Card>
        )}
        {kb && (
          <Card className="flex flex-col gap-1.5 p-4">
            <span className="text-xs text-muted">Korapay balance (payouts)</span>
            {kb.ok ? (
              <>
                <span className="text-[22px] font-extrabold">{formatMoney(kb.availableKobo / 100, "NGN", 2)}</span>
                <span className="text-xs font-semibold text-muted">{kb.pendingKobo ? `${formatMoney(kb.pendingKobo / 100, "NGN", 2)} pending settlement` : "Available to pay out"}</span>
              </>
            ) : (
              <span className="text-xs font-semibold text-danger">Korapay didn&apos;t answer: {kb.error.slice(0, 60)}</span>
            )}
          </Card>
        )}
      </section>
      {traffic && <TrafficCard t={traffic} />}
      {pro && <DataCostCard income={pro.income / 100} sold={pro.sold} members={pro.members} cost={cfg.dataCost} monthPrice={cfg.proMonthPrice} />}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] gap-4">
        <Card className="p-5">
          <MoneyFlowChart data={o.moneyFlow} />
        </Card>
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Action queue</CardTitle>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {o.queue.map((q) => (
              <li key={q.kind}>
                <Link prefetch={false} href={q.href} className="flex items-center gap-3 rounded-lg border border-line-soft px-3 py-2.5 text-ink hover:border-orange hover:text-ink">
                  <div className={cn("grid size-[34px] flex-none place-items-center rounded-lg", queueStyle[q.kind].className)} aria-hidden>
                    {queueStyle[q.kind].icon}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold">{q.label}</span>
                    <span className="truncate text-xs text-muted">{q.sub}</span>
                  </div>
                  <span className="font-extrabold">{q.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <WithdrawalsTable rows={o.withdrawals} threshold={(await getSettings()).withdrawalThreshold} canDecide={can(admin.role, "withdrawals.review")} />

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] gap-4">
        <Card className="flex flex-col gap-2.5 p-5">
          <div className="flex justify-between">
            <CardTitle>Audit log</CardTitle>
            <Link prefetch={false} href="/admin/audit-logs" className="text-[13px] font-semibold">
              See all
            </Link>
          </div>
          <ul className="m-0 list-none p-0">
            {o.audit.map((a) => (
              <li key={a.id} className="flex gap-3 border-t border-line-soft py-2 text-[13px]">
                <time className="w-11 flex-none font-mono text-muted">{a.time}</time>
                <span className="flex-1 leading-normal">
                  <strong>{a.actor}</strong> {a.action}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="flex flex-col gap-2.5 p-5">
          <div className="flex items-center justify-between gap-2">
            <CardTitle>System health</CardTitle>
            <Link href="/admin/system-health" prefetch={false} className="text-[13px] font-semibold">
              Open System Health / test the AI →
            </Link>
          </div>
          <SystemHealthGrid items={o.health} />
        </Card>
      </div>
    </>
  );
}
