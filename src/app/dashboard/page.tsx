import Link from "next/link";
import { Approx } from "@/components/Approx";
import type { ReactNode } from "react";
import { FaArrowDown, FaArrowRotateLeft, FaArrowUp, FaBitcoin, FaBookOpen, FaBuilding, FaGift, FaPlus, FaReceipt, FaUserPlus, FaWallet } from "react-icons/fa6";
import { InviteCard } from "@/components/dashboard/InviteCard";
import { KycBanner } from "@/components/dashboard/KycBanner";
import { PerformanceCard } from "@/components/dashboard/PerformanceCard";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { MetricCard } from "@/components/ui/MetricCard";
import { cn } from "@/components/ui/cn";
import { formatMoney, formatSigned } from "@/lib/format";
import type { TxKind, TxStatus } from "@/lib/types";
import { requireUser } from "@/server/auth";
import { getDashboardData } from "@/server/queries/dashboard";

const txIcons: Record<TxKind, ReactNode> = {
  deposit: <FaArrowDown />,
  withdrawal: <FaArrowUp />,
  investment: <FaBuilding />,
  crypto: <FaBitcoin />,
  read: <FaBookOpen />,
  referral: <FaUserPlus />,
  promo: <FaGift />,
  refund: <FaArrowRotateLeft />,
  other: <FaReceipt />,
};

const txStatusColor: Record<TxStatus, string> = {
  Completed: "text-success",
  Pending: "text-warning",
  Processing: "text-blue dark:text-series-actual",
  Failed: "text-danger",
};

export default async function DashboardPage() {
  const user = await requireUser();
  const d = await getDashboardData(user);
  const cur = d.currency;

  return (
    <>
      <h1 className="sr-only">Dashboard</h1>
      <KycBanner status={d.user.kycStatus} reason={d.user.kycReason} />

      {/* Balances. Wallets stay visually separate. */}
      <section aria-label="Balances" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-4">
        <div className="flex flex-col gap-2.5 rounded-lg bg-black p-[22px] text-white ring-1 ring-white/10 sm:col-span-2">
          <div className="flex justify-between text-[13px] text-gray-400">
            <span>Total balance</span>
            <span>{cur}</span>
          </div>
          <span className="text-[clamp(28px,3.5vw,36px)] font-extrabold">{formatMoney(d.balances.total, cur, 2)}</span>
          <div className="mt-1.5 flex flex-wrap gap-2.5">
            <ButtonLink href="/dashboard/wallet#deposit" size="sm">
              <FaPlus aria-hidden />
              Deposit
            </ButtonLink>
            <ButtonLink href="/dashboard/wallet" size="sm" variant="outline-dark" className="border">
              Withdraw
            </ButtonLink>
          </div>
        </div>
        <MetricCard
          label="Available to invest"
          icon={<FaWallet className="text-blue dark:text-series-actual" aria-hidden />}
          value={formatMoney(d.balances.funding, cur)}
          note="Funding wallet"
        />
        <MetricCard
          label="Investment value"
          icon={<FaBuilding className="text-orange" aria-hidden />}
          value={formatMoney(d.balances.investmentValue, cur)}
          note={`${d.balances.activeInvestments} active · actual`}
        />
        <MetricCard
          label="Reward balance"
          icon={<FaGift className="text-success" aria-hidden />}
          value={formatMoney(d.balances.reward, cur)}
          note={`${formatMoney(d.balances.rewardPending, cur)} pending`}
        />
      </section>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] gap-4">
        <PerformanceCard performance={d.performance} />

        <Card className="flex flex-col gap-3.5 p-[22px]">
          <div className="flex justify-between">
            <CardTitle>Active investments</CardTitle>
            <Link prefetch={false} href="/dashboard/investments" className="text-[13px] font-semibold">
              See all
            </Link>
          </div>
          {d.investments.length === 0 ? (
            <EmptyState
              icon={<FaBuilding />}
              title="No investments yet"
              body="Once you're verified, explore vetted property offerings and buy units from your Funding wallet."
              action={<ButtonLink href="/dashboard/explore" size="sm">Explore properties</ButtonLink>}
            />
          ) : (
            <ul className="m-0 list-none p-0">
              {d.investments.map((i) => (
                <li key={i.id} className="flex items-center gap-3.5 border-t border-line-soft py-2.5">
                  <div className="grid size-11 flex-none place-items-center rounded-lg bg-page text-blue dark:text-series-actual" aria-hidden>
                    <FaBuilding />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold">{i.name}</span>
                    <span className="text-xs text-muted">
                      {i.units} units · {i.status}
                    </span>
                  </div>
                  <div className="flex flex-col items-end">
                    <span className="text-sm font-bold">{formatMoney(i.value, cur)}</span>
                    <Approx amount={i.value} from={cur} className="text-[11px] font-normal text-muted" />
                    <span className={`text-xs font-semibold ${i.returnPct < 0 ? "text-danger" : "text-success"}`}>{i.returnPct >= 0 ? "+" : ""}{i.returnPct.toFixed(2)}%</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] gap-4">
        <Card className="flex flex-col gap-1.5 p-[22px]">
          <div className="mb-2 flex justify-between">
            <CardTitle>Recent transactions</CardTitle>
            <Link prefetch={false} href="/dashboard/transactions" className="text-[13px] font-semibold">
              See all
            </Link>
          </div>
          <ul className="m-0 list-none p-0">
            {d.transactions.map((t) => (
              <li key={t.id} className="flex items-center gap-3 border-t border-line-soft py-2.5">
                <div className="grid size-9 flex-none place-items-center rounded-full bg-page text-body" aria-hidden>
                  {txIcons[t.kind]}
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">{t.label}</span>
                  <span className="text-xs text-muted">
                    <span className="font-mono">{t.ref}</span> · {t.date}
                  </span>
                </div>
                <div className="flex flex-col items-end gap-0.5">
                  <span className={cn("text-sm font-bold", t.amount > 0 ? "text-success" : "text-ink")}>{formatSigned(t.amount, cur)}</span>
                  <span className={cn("text-[11px] font-semibold", txStatusColor[t.status])}>{t.status}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <InviteCard referral={d.referral} />
      </div>
    </>
  );
}
