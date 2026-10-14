import { markVisit } from "@/server/missions";
import { LoginCalendarCard } from "@/components/dashboard/GamesExtras";
import { loginCalendar } from "@/server/extras";
import { InstallApp } from "@/components/InstallApp";
import Link from "next/link";
import type { ReactNode } from "react";
import { FaArrowDown, FaArrowRotateLeft, FaArrowUp, FaBitcoin, FaBookOpen, FaBuilding, FaFutbol, FaGift, FaPlus, FaReceipt, FaTicket, FaUserPlus, FaWallet } from "react-icons/fa6";
import { InviteCard } from "@/components/dashboard/InviteCard";
import { KycBanner } from "@/components/dashboard/KycBanner";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { MetricCard } from "@/components/ui/MetricCard";
import { cn } from "@/components/ui/cn";
import { formatOdds, K } from "@/lib/betting";
import { formatMoney, formatSigned } from "@/lib/format";
import type { TxKind, TxStatus } from "@/lib/types";
import { requireUser } from "@/server/auth";
import { listBets, playBalance } from "@/server/betting";
import { listFreeBets } from "@/server/promos";
import { getRg } from "@/server/rg";
import { getSettings } from "@/server/settings";
import { getDashboardData } from "@/server/queries/dashboard";
import { getLang } from "@/server/lang";
import { fill, memberDict } from "@/lib/i18n/member";
import { savingsRules } from "@/server/settings";
import { sweepSavings } from "@/server/savings";
import { RoyalInventraAd } from "@/components/RoyalInventraAd";
import { BillsPromo } from "@/components/BillsPromo";
import { ApiPromo } from "@/components/ApiPromo";
import { ReviewForm } from "@/components/Reviews";
import { TelegramJoin } from "@/components/TelegramJoin";
import { StartTour } from "@/components/dashboard/StartTour";
import { myReview } from "@/server/proof";
import { billServices, billsEnabled } from "@/server/bills";
import { aiOff, gameOff } from "@/server/gamecontrols";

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
  // Win & Save and the win target act on new winnings first.
  await sweepSavings(user.id, await savingsRules()).catch(() => 0);
  // Counts towards the streak mission.
  await markVisit(user.id).catch(() => {});
  const cfg = await getSettings();
  const real = cfg.realBetting;
  const assistantPaused = await aiOff("assistant");
  const review = await myReview(user.id).catch(() => null);
  const [d, demo, bets, rg, freeBets, cal] = await Promise.all([
    getDashboardData(user), real ? Promise.resolve(0) : playBalance(user.id), listBets(user.id, 50, real ? "real" : "demo"), getRg(user.id), listFreeBets(user.id),
    real ? loginCalendar(user.id, cfg.loginRewardBase * 100) : Promise.resolve(null),
  ]);
  const freeReady = freeBets.filter((f) => f.status === "available");
  const openBets = bets.filter((b) => b.status === "open");
  const cur = d.currency;
  const m = memberDict(await getLang());
  const h = m.home;

  return (
    <>
      <h1 className="sr-only">Dashboard</h1>
      <KycBanner status={d.user.kycStatus} reason={d.user.kycReason} />
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <StartTour name={user.name.split(" ")[0] || "friend"} />
      <InstallApp />
      {cal && !rg.excluded && <LoginCalendarCard cal={cal} />}
      {real && (
        <section aria-label="New on Wealthora" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-3">
          {[
            ["/dashboard/group", "👥 Group tickets", "Bet with friends, share the winnings automatically."],
            ["/dashboard/savings", "🐷 Win & Save", "Lock a share of every win. Set a win target."],
            ...(assistantPaused ? [] : [["/dashboard/assistant", "🤖 Ask Wealthora", "Your betting assistant, in your language."]]),
          ].map(([href, title, body]) => (
            <Link key={href} href={href!} prefetch={false} className="flex flex-col gap-0.5 rounded-lg border border-line bg-card px-4 py-3 text-ink no-underline hover:border-orange">
              <span className="text-sm font-bold">{title}</span>
              <span className="text-xs text-muted">{body}</span>
            </Link>
          ))}
        </section>
      )}
      {!(await gameOff("bills")) && <BillsPromo live={billsEnabled()} pins={billServices().education.length > 0} signedIn compact />}
      {!(await gameOff("apipromo")) && !(await gameOff("api")) && <ApiPromo signedIn compact />}
      <TelegramJoin compact />
      <RoyalInventraAd compact />
      <section aria-label="Rate Wealthora" className="flex flex-col gap-2 rounded-lg border border-line bg-card p-4">
        <span className="text-sm font-bold">{review ? "Your review" : "Enjoying Wealthora? Tell others"}</span>
        <ReviewForm mine={review} />
      </section>
      {freeReady.length > 0 && !rg.excluded && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success/30 bg-success-tint px-5 py-4">
          <div className="flex items-center gap-3">
            <FaGift className="flex-none text-xl text-success" aria-hidden />
            <div className="flex flex-col">
              <span className="text-sm font-bold">
                {freeReady.length === 1 ? fill(h.freeOne, { amount: formatMoney(freeReady[0]!.amount / K) }) : fill(h.freeMany, { n: freeReady.length })}
              </span>
              <span className="text-[13px] text-body">{h.freeHow}</span>
            </div>
          </div>
          <Link href="/dashboard/sports" className="text-sm font-semibold">
            {h.useIt}
          </Link>
        </div>
      )}

      {/* Balances. Wallets stay visually separate. */}
      <section aria-label="Balances" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-4">
        <div className="flex flex-col gap-2.5 rounded-lg bg-black p-[22px] text-white ring-1 ring-white/10 sm:col-span-2">
          <div className="flex justify-between text-[13px] text-gray-400">
            <span>{h.total}</span>
            <span>{cur}</span>
          </div>
          <span className="text-[clamp(28px,3.5vw,36px)] font-extrabold">{formatMoney(d.balances.total, cur, 2)}</span>
          <div className="mt-1.5 flex flex-wrap gap-2.5">
            <ButtonLink href="/dashboard/sports" size="sm">
              <FaFutbol aria-hidden />
              {h.betSports}
            </ButtonLink>
            <ButtonLink href="/dashboard/wallet#deposit" size="sm" variant="outline-dark" className="border">
              <FaPlus aria-hidden />
              {h.deposit}
            </ButtonLink>
            <ButtonLink href="/dashboard/wallet" size="sm" variant="outline-dark" className="border">
              {h.withdraw}
            </ButtonLink>
          </div>
        </div>
        <MetricCard
          label={real ? h.available : "Funding wallet"}
          icon={<FaWallet className="text-blue dark:text-series-actual" aria-hidden />}
          value={formatMoney(d.balances.funding, cur)}
          note={h.availableNote}
        />
        {real ? (
          <MetricCard
            label={h.staked}
            icon={<FaFutbol className="text-orange" aria-hidden />}
            value={formatMoney(openBets.filter((b) => b.mode === "real").reduce((s, b) => s + b.stake, 0) / K, "NGN", 2)}
            note={openBets.length === 1 ? h.openOne : fill(h.openMany, { n: openBets.length })}
          />
        ) : (
          <MetricCard
            label="Demo balance"
            icon={<FaFutbol className="text-orange" aria-hidden />}
            value={formatMoney(demo / K, "NGN", 2)}
            note={`${openBets.length} open bet${openBets.length === 1 ? "" : "s"} · play money`}
          />
        )}
        <MetricCard
          label={h.reward}
          icon={<FaGift className="text-success" aria-hidden />}
          value={formatMoney(d.balances.reward, cur)}
          note={fill(h.pending, { amount: formatMoney(d.balances.rewardPending, cur) })}
        />
      </section>

      <Card className="flex flex-col gap-3.5 p-[22px]">
        <div className="flex justify-between">
          <CardTitle>{h.openBets}</CardTitle>
          <Link prefetch={false} href="/dashboard/bets" className="text-[13px] font-semibold">
            {h.seeAll}
          </Link>
        </div>
        {openBets.length === 0 ? (
          <EmptyState
            icon={<FaFutbol />}
            title={h.noOpen}
            body={real ? h.noOpenBody : "Pick a match, choose an outcome and place a bet from your demo balance."}
            action={<ButtonLink href="/dashboard/sports" size="sm">{h.betSports}</ButtonLink>}
          />
        ) : (
          <ul className="m-0 list-none p-0">
            {openBets.slice(0, 5).map((b) => (
              <li key={b.id} className="flex items-center gap-3.5 border-t border-line-soft py-2.5">
                <div className="grid size-11 flex-none place-items-center rounded-lg bg-page text-blue dark:text-series-actual" aria-hidden>
                  <FaTicket />
                </div>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">{b.legs.length > 1 ? fill(m.bet.acca, { n: b.legs.length }) : (b.legs[0]?.label ?? m.bet.single)}</span>
                  <span className="text-xs text-muted">
                    {b.ref} · {m.bet.odds} {formatOdds(b.odds)}
                  </span>
                </div>
                <div className="flex flex-col items-end">
                  <span className="text-sm font-bold">{formatMoney(b.stake / K, "NGN", 2)}</span>
                  <span className="text-xs font-semibold text-success">{fill(m.bet.pays, { amount: formatMoney(b.potential / K, "NGN", 2) })}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] gap-4">
        <Card className="flex flex-col gap-1.5 p-[22px]">
          <div className="mb-2 flex justify-between">
            <CardTitle>{h.recentTx}</CardTitle>
            <Link prefetch={false} href="/dashboard/transactions" className="text-[13px] font-semibold">
              {h.seeAll}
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
