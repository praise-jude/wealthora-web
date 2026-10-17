import type { Metadata } from "next";
import { FaGift, FaWallet } from "react-icons/fa6";
import { DepositTabs } from "@/components/dashboard/DepositTabs";
import { CashCollect } from "@/components/dashboard/CashCollect";
import { WithdrawForm } from "@/components/dashboard/WithdrawForm";
import { Card, CardTitle } from "@/components/ui/Card";
import { MetricCard } from "@/components/ui/MetricCard";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { assetMeta } from "@/lib/crypto";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { get, list, Q } from "@/server/appwrite";
import { openCashRequest } from "@/server/shop";
import { getDashboardData, kycOf } from "@/server/queries/dashboard";
import { activeGateways, GATEWAY_NAMES } from "@/server/gateways";
import { localMoney } from "@/server/localmoney";
import { describeCampaign, liveCampaigns } from "@/server/promos";
import { activeCurrencies, listMyBankDeposits } from "@/server/queries/bank";
import { listMyCardPayments } from "@/server/queries/cards";
import { activeAssetIds } from "@/server/queries/cryptoWallets";
import { listMyCryptoDeposits, memoFor } from "@/server/queries/deposits";
import { savingsRules } from "@/server/settings";
import { sweepSavings } from "@/server/savings";
import { SendMoney } from "@/components/dashboard/SendMoney";
import { myTransfers, walletId } from "@/server/transfers";
import { getSettings } from "@/server/settings";


export const metadata: Metadata = { title: "Wallet" };

const wTone: Record<string, Tone> = { pending_review: "warning", awaiting_second_approval: "info", approved: "info", processing: "info", paid: "success", returned: "warning", rejected: "danger" };
const wLabel: Record<string, string> = { pending_review: "Under review", awaiting_second_approval: "Under review", approved: "Approved · payout pending", processing: "Being sent to your bank", paid: "Paid", returned: "Returned to wallet", rejected: "Rejected" };

export default async function WalletPage({ searchParams }: PageProps<"/dashboard/wallet">) {
  const { reference: refParam } = await searchParams;
  // Some gateways add their own ?reference= to the return address, so it can arrive twice.
  const reference = Array.isArray(refParam) ? refParam[0] : refParam;
  const user = await requireUser();
  // Win & Save and the win target act on new winnings first.
  await sweepSavings(user.id, await savingsRules()).catch(() => 0);
  const d = await getDashboardData(user);
  const kyc = await kycOf(user.id);
  const { rows: withdrawals } = await list<{ ref: string; amount: number; method: string; status: string; reason: string | null; payout_ref: string | null; created_at: string }>("withdrawals", [Q.equal("user_id", user.id), Q.desc("created_at"), Q.limit(20)]);
  // Members in Ghana / Kenya (once that country is open) pay in cedis / shillings by mobile money; everyone else in naira.
  const local = await localMoney(user.id);
  const localInfo = local ? { currency: local.currency, symbol: local.symbol, country: local.name, fx: local.fx, momo: local.momo } : null;
  const gateways = activeGateways(local?.currency ?? "NGN").map((id) => ({ id, name: GATEWAY_NAMES[id] }));
  const cardEnabled = gateways.length > 0;
  // Members who belong to a shop agent can also collect cash from them.
  const me = await get<{ referred_by: string | null }>("users", user.id);
  const myAgent = me?.referred_by ? await get<{ name: string; agent: boolean | null; disabled: boolean | null }>("users", me.referred_by) : null;
  const hasAgent = Boolean(myAgent?.agent && !myAgent.disabled);
  const cashOpen = hasAgent ? await openCashRequest(user.id) : null;
  const [myWalletId, transfers, cfgT] = await Promise.all([walletId(user.id), myTransfers(user.id), getSettings()]);
  const [deposits, bankDeposits, currencies, assets, cardPayments, campaigns] = await Promise.all([
    listMyCryptoDeposits(user.id),
    listMyBankDeposits(user.id),
    activeCurrencies(),
    activeAssetIds().then((ids) => ids.map((id) => assetMeta(id)!)),
    cardEnabled ? listMyCardPayments(user.id) : Promise.resolve([]),
    liveCampaigns(user.id),
  ]);

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Wallet</h1>

      {/* Wallets stay visually separate. */}
      <section aria-label="Wallets" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-4">
        <MetricCard label="Funding wallet" icon={<FaWallet className="text-blue dark:text-series-actual" aria-hidden />} value={formatMoney(d.balances.funding)} note="Available to bet or withdraw" />
        <MetricCard label="Reward wallet" icon={<FaGift className="text-success" aria-hidden />} value={formatMoney(d.balances.reward)} note={`${formatMoney(d.balances.rewardPending)} pending`} />
      </section>

      {(cfgT.realBetting || cfgT.transfersWhilePaused) && (
        <Card id="send" className="flex flex-col gap-4 p-[22px]">
          <CardTitle>Send and receive money</CardTitle>
          <SendMoney myId={myWalletId} history={transfers} limits={{ max: cfgT.transferMax * 100, daily: cfgT.transferDaily * 100, admin: user.role !== "user" }} twoStep={Boolean(user.twoStep)} />
        </Card>
      )}

      <Card id="deposit" className="flex scroll-mt-6 flex-col gap-4 p-[22px]">
        <CardTitle>Deposit</CardTitle>
        {campaigns.map((c) => (
          <p key={c.id} className="m-0 flex items-start gap-2.5 rounded-lg border border-orange/40 bg-orange-tint px-4 py-3 text-sm leading-relaxed text-ink">
            <FaGift className="mt-1 flex-none text-orange" aria-hidden />
            <span>
              <strong>{c.name}:</strong> {describeCampaign(c)} on deposits of {formatMoney(c.minDeposit / 100)} or more. Use it on bets with total odds of {(c.minOdds / 100).toFixed(2)}+
              within {c.days} days; if it wins you keep the winnings.{c.kind === "first" ? " First deposit only." : ""} Ends {formatDateTime(c.endsAt)}.
            </span>
          </p>
        ))}
        <DepositTabs currencies={currencies} assets={assets} bankDeposits={bankDeposits} cryptoDeposits={deposits} memo={memoFor(user.number)} cardEnabled={cardEnabled} gateways={gateways} local={localInfo} cardPayments={cardPayments} returnRef={typeof reference === "string" ? reference : undefined} />
      </Card>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] gap-4">
        <Card id="withdraw" className="flex flex-col gap-4 p-[22px]">
          <CardTitle>Withdraw</CardTitle>
          <WithdrawForm twoStep={user.twoStep} local={localInfo} disabledReason={kyc.status !== "verified" ? "Withdrawals unlock once your KYC is verified. Complete verification from your Profile." : undefined} />
        </Card>
        {hasAgent && (
          <Card id="cash" className="flex flex-col gap-4 p-[22px]">
            <CardTitle>Collect cash from my agent</CardTitle>
            <p className="m-0 text-sm text-body">Your agent is {myAgent!.name}.</p>
            <CashCollect
              twoStep={user.twoStep}
              open={cashOpen ? { amount: formatMoney(cashOpen.amount / 100), expires: formatDateTime(cashOpen.expiresAt) } : null}
              disabledReason={kyc.status !== "verified" ? "Cash collection unlocks once your KYC is verified. Complete verification from your Profile." : undefined}
            />
          </Card>
        )}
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
                    {(w.status === "rejected" || w.status === "returned") && w.reason ? ` · ${w.reason}` : ""}{w.status === "paid" && w.payout_ref ? ` · ref ${w.payout_ref}` : ""}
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
