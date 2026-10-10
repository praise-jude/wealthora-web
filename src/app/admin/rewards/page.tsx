import type { Metadata } from "next";
import Link from "next/link";
import { EndCampaignButton, NewCampaignForm } from "@/components/admin/CampaignAdmin";
import { PayCashbackButton } from "@/components/dashboard/LoyaltyButtons";
import { VIP_LEVELS } from "@/lib/vip";
import { CancelFreeBetButton, GiveFreeBetForm } from "@/components/admin/FreeBetAdmin";
import { formatDateTime } from "@/lib/format";
import { describeCampaign, listCampaigns } from "@/server/promos";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { formatMoney, formatSigned } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { freeBetsOverview, rewardsOverview } from "@/server/queries/adminMisc";
import { getSettings } from "@/server/settings";
import { AirtimeGrantForm } from "@/components/admin/AirtimeGrantForm";

export const metadata: Metadata = { title: "Rewards" };

const kindLabel: Record<string, string> = { read: "Read & Earn", referral: "Referrals", promo: "Promotions" };
const fbTone: Record<string, Tone> = { available: "success", used: "info", expired: "neutral", cancelled: "danger" };

export default async function AdminRewardsPage() {
  await requireAdmin("rewards.manage");
  const [r, cfg, freeBets, campaigns] = await Promise.all([rewardsOverview(), getSettings(), freeBetsOverview(), listCampaigns()]);

  return (
    <>
      <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        <Card className="flex flex-col gap-1 p-4">
          <span className="text-xs text-muted">Rewards paid, all time</span>
          <span className="text-[22px] font-extrabold">{formatMoney(r.total)}</span>
        </Card>
        <Card className="flex flex-col gap-1 p-4">
          <span className="text-xs text-muted">Pending</span>
          <span className="text-[22px] font-extrabold">{formatMoney(r.pending)}</span>
        </Card>
        {r.byKind.map((k) => (
          <Card key={k.kind} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{kindLabel[k.kind] ?? k.kind}</span>
            <span className="text-[22px] font-extrabold">{formatMoney(k.amount)}</span>
          </Card>
        ))}
      </section>

      <Card className="flex flex-col gap-2 p-5">
        <CardTitle>Current rules</CardTitle>
        <p className="m-0 text-sm text-body">
          Read &amp; Earn: {cfg.readPoints} points per article × {formatMoney(cfg.readPointValue)} = {formatMoney(cfg.readPoints * cfg.readPointValue)}, up to {cfg.readDailyLimit} articles a day. Referral reward: {formatMoney(cfg.referralReward)}.
        </p>
        <p className="m-0 text-xs text-muted">
          Change these in <Link href="/admin/settings">Settings</Link> and post articles under <Link href="/admin/read-and-earn">Read &amp; Earn</Link>.
        </p>
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>VIP weekly cashback</CardTitle>
        <p className="m-0 max-w-3xl text-sm leading-relaxed text-body">
          Members earn 1 point per ₦100 staked and move up levels: {VIP_LEVELS.map((l) => `${l.name} ${l.points.toLocaleString("en-US")}+ (${l.cashbackPct}%)`).join(", ")}. Each week, pay the cashback on
          last week&apos;s real-money net losses into Reward wallets. Paying twice for the same week is impossible.
        </p>
        <PayCashbackButton />
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-1">
          <CardTitle>Deposit bonus campaigns</CardTitle>
          <p className="m-0 max-w-3xl text-sm leading-relaxed text-body">Give members a share of their deposit as a free bet, for example 100% of the first deposit up to ₦10,000.</p>
        </div>
        <NewCampaignForm defaultOdds={(cfg.freeBetMinOdds / 100).toFixed(2)} defaultDays={cfg.freeBetDays} />
        {campaigns.length > 0 && (
          <ul className="m-0 list-none border-t border-line p-0 pt-1">
            {campaigns.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft py-2.5 text-[13px] first:border-t-0">
                <div className="flex min-w-0 flex-1 basis-64 flex-col">
                  <span className="font-semibold">
                    {c.name} · {describeCampaign(c)}
                  </span>
                  <span className="text-xs text-muted">
                    Deposits of {formatMoney(c.minDeposit / 100)}+ · odds {(c.minOdds / 100).toFixed(2)}+ · {c.days} days{c.kind === "reload" ? ` · up to ${c.perMember} per member` : ""} ·{" "}
                    {formatDateTime(c.startsAt)} to {formatDateTime(c.endsAt)} · given {c.given} ({formatMoney(c.total / 100)})
                  </span>
                </div>
                <StatusBadge tone={c.live ? "success" : c.upcoming ? "info" : "neutral"}>
                  {c.live ? "Running" : c.upcoming ? "Scheduled" : "Ended"}
                </StatusBadge>
                {c.stoppable && <EndCampaignButton id={c.id} />}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-1">
          <CardTitle>Free bets</CardTitle>
          <p className="m-0 max-w-3xl text-sm leading-relaxed text-body">
            A free bet is a stake you pay for. If it wins the member keeps the winnings (not the stake); if it loses it costs you nothing. It can only be used on a bet with at least the minimum total odds, before it expires, and it can&apos;t be cashed out.{" "}
            {cfg.welcomeFreeBet > 0
              ? `New members get a ${formatMoney(cfg.welcomeFreeBet)} welcome free bet after their first deposit of ${formatMoney(cfg.cardMin)} or more.`
              : "The welcome free bet is switched off (set an amount in Settings → Promotions to turn it on)."}
          </p>
        </div>
        <GiveFreeBetForm defaultOdds={(cfg.freeBetMinOdds / 100).toFixed(2)} defaultDays={cfg.freeBetDays} />
        {freeBets.length > 0 && (
          <ul className="m-0 list-none border-t border-line p-0 pt-1">
            {freeBets.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft py-2.5 text-[13px] first:border-t-0">
                <div className="flex min-w-0 flex-1 basis-56 flex-col">
                  <span className="truncate font-semibold">
                    {f.member} · {formatMoney(f.amount)}
                  </span>
                  <span className="truncate text-xs text-muted">
                    {f.email} · odds {f.minOdds}+ · {f.source} · given {f.when} · expires {f.expires}
                    {f.note ? ` · ${f.note}` : ""}
                  </span>
                </div>
                <StatusBadge tone={fbTone[f.status] ?? "neutral"}>{f.status}</StatusBadge>
                {f.status === "available" && <CancelFreeBetButton id={f.id} />}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-1 p-5">
        <CardTitle className="mb-2">Latest reward activity</CardTitle>
        {r.recent.length === 0 ? (
          <p className="m-0 text-sm text-muted">No rewards yet. They appear as members read articles.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {r.recent.map((x) => (
              <li key={x.ref} className="flex items-center gap-3 border-t border-line-soft py-2.5 text-[13px] first:border-t-0">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{x.description}</span>
                  <span className="truncate text-xs text-muted">
                    {x.member} · <span className="font-mono">{x.ref}</span> · {x.status} · {x.when}
                  </span>
                </div>
                <span className="font-bold text-success">{formatSigned(x.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>Give airtime</CardTitle>
        <p className="m-0 text-sm text-body">
          For contest winners and sponsor prizes. The member claims it under Rewards (picking the network) and it is paid from your VTpass wallet. Referral airtime is set in
          Settings → Promotions.
        </p>
        <AirtimeGrantForm />
      </Card>
    </>
  );
}
