import type { Metadata } from "next";
import { FaBuilding, FaCreditCard, FaGift, FaWallet } from "react-icons/fa6";
import QRCode from "qrcode";
import type { DepositAsset } from "@/components/dashboard/CryptoDeposit";
import { DepositTabs } from "@/components/dashboard/DepositTabs";
import { WithdrawForm } from "@/components/dashboard/WithdrawForm";
import { Card, CardTitle } from "@/components/ui/Card";
import { MetricCard } from "@/components/ui/MetricCard";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { cryptoAssets } from "@/lib/crypto";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { list, Q } from "@/server/appwrite";
import { getDashboardData, kycOf } from "@/server/queries/dashboard";
import { activeCurrencies, listMyBankDeposits } from "@/server/queries/bank";
import { listMyCryptoDeposits, memoFor } from "@/server/queries/deposits";

// QR codes for the fixed company wallets never change, so generate each once per server process.
const qrCache = new Map<string, string>();
async function qrFor(address: string) {
  let q = qrCache.get(address);
  if (!q) {
    q = await QRCode.toDataURL(address, { margin: 1, width: 336, errorCorrectionLevel: "M" });
    qrCache.set(address, q);
  }
  return q;
}

export const metadata: Metadata = { title: "Wallet" };

const wTone: Record<string, Tone> = { pending_review: "warning", awaiting_second_approval: "info", approved: "success", rejected: "danger" };
const wLabel: Record<string, string> = { pending_review: "Under review", awaiting_second_approval: "Under review", approved: "Approved", rejected: "Rejected" };

export default async function WalletPage() {
  const user = await requireUser();
  const d = await getDashboardData(user);
  const kyc = await kycOf(user.id);
  const { rows: withdrawals } = await list<{ ref: string; amount: number; method: string; status: string; reason: string | null; created_at: string }>("withdrawals", [Q.equal("user_id", user.id), Q.desc("created_at"), Q.limit(20)]);
  const cardEnabled = Boolean(process.env.PAYSTACK_SECRET_KEY || process.env.FLUTTERWAVE_SECRET_KEY);
  const [deposits, bankDeposits, currencies, assets] = await Promise.all([
    listMyCryptoDeposits(user.id),
    listMyBankDeposits(user.id),
    activeCurrencies(),
    Promise.all(cryptoAssets().map(async (a): Promise<DepositAsset> => ({ id: a.id, symbol: a.symbol, name: a.name, network: a.network, address: a.address, warning: a.warning, hashExample: a.hashExample, qr: await qrFor(a.address) }))),
  ]);

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Wallet</h1>

      {/* Wallets stay visually separate. */}
      <section aria-label="Wallets" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-4">
        <MetricCard label="Funding wallet" icon={<FaWallet className="text-blue dark:text-series-actual" aria-hidden />} value={formatMoney(d.balances.funding)} note="Available to invest or withdraw" />
        <MetricCard label="Reward wallet" icon={<FaGift className="text-success" aria-hidden />} value={formatMoney(d.balances.reward)} note={`${formatMoney(d.balances.rewardPending)} pending`} />
        <MetricCard
          label="Investment ledger"
          icon={<FaBuilding className="text-orange" aria-hidden />}
          value={formatMoney(d.balances.investmentValue)}
          note={`${d.balances.activeInvestments} active · actual`}
        />
      </section>

      <Card id="deposit" className="flex scroll-mt-6 flex-col gap-4 p-[22px]">
        <CardTitle>Deposit</CardTitle>
        <DepositTabs currencies={currencies} assets={assets} bankDeposits={bankDeposits} cryptoDeposits={deposits} memo={memoFor(user.number)} />
        <div className="flex items-start gap-3 rounded-lg border border-line bg-field px-4 py-3 text-sm text-body">
          <FaCreditCard className="mt-0.5 flex-none text-orange" aria-hidden />
          {cardEnabled ? "Card payments are processed by our payment partner and confirmed by signed webhook before they reach your wallet." : "Instant card payments open once a payment provider (Paystack or Flutterwave) is connected. Bank transfer and crypto are available now."}
        </div>
      </Card>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] gap-4">
        <Card id="withdraw" className="flex flex-col gap-4 p-[22px]">
          <CardTitle>Withdraw</CardTitle>
          <WithdrawForm disabledReason={kyc.status !== "verified" ? "Withdrawals unlock once your KYC is verified. Complete verification from your Profile." : undefined} />
        </Card>
      </div>

      <Card className="flex flex-col gap-1.5 p-[22px]">
        <CardTitle className="mb-2">Withdrawal requests</CardTitle>
        {withdrawals.length === 0 ? (
          <p className="m-0 text-sm text-muted">No withdrawal requests yet.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {withdrawals.map((w) => (
              <li key={w.ref} className="flex flex-wrap items-center gap-3 border-t border-line-soft py-2.5 text-sm">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold">{w.method}</span>
                  <span className="text-xs text-muted">
                    <span className="font-mono">{w.ref}</span> · {formatDateTime(w.created_at)}
                    {w.status === "rejected" && w.reason ? ` · ${w.reason}` : ""}
                  </span>
                </div>
                <span className="font-bold">{formatMoney(w.amount / 100)}</span>
                <StatusBadge tone={wTone[w.status] ?? "neutral"}>{wLabel[w.status] ?? w.status}</StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
