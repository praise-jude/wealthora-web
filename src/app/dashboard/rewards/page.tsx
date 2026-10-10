import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import { formatDateTime, formatMoney, formatSigned } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { myRewards } from "@/server/queries/memberRewards";
import { listFreeBets } from "@/server/promos";
import { formatOdds } from "@/lib/betting";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { getSettings } from "@/server/settings";
import { GiftCard } from "@/components/dashboard/GiftCard";
import { sentGifts } from "@/server/gifts";
import { AirtimeRewards } from "@/components/dashboard/AirtimeRewards";
import { AIRTIME_NETWORKS, myAirtime } from "@/server/airtime";

export const metadata: Metadata = { title: "Rewards" };

const kindLabel: Record<string, string> = { read: "Read & Earn", referral: "Referrals", promo: "Promotions" };
const fbTone: Record<string, Tone> = { available: "success", used: "info", expired: "neutral", cancelled: "neutral" };

export default async function RewardsPage() {
  const user = await requireUser();
  const [r, cfg, freeBets, gifts, airtime] = await Promise.all([myRewards(user.id), getSettings(), listFreeBets(user.id), sentGifts(user.id), myAirtime(user.id)]);

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Rewards</h1>
      {(airtime.length > 0 || cfg.referralAirtime > 0) && (
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Airtime rewards</CardTitle>
          {cfg.referralAirtime > 0 && (
            <p className="m-0 text-sm text-body">
              Get {formatMoney(cfg.referralAirtime)} airtime for every {cfg.referralAirtimeEvery} friends you invite who verify their account.{" "}
              <Link href="/dashboard/referrals">Invite friends →</Link>
            </p>
          )}
          {airtime.length > 0 ? <AirtimeRewards rewards={airtime} networks={AIRTIME_NETWORKS} phone={user.phone ?? ""} /> : <p className="m-0 text-sm text-muted">Airtime you win shows here.</p>}
        </Card>
      )}
      <section aria-label="Reward wallet" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        <Card className="flex flex-col gap-1 p-4">
          <span className="text-xs text-muted">Reward wallet</span>
          <span className="text-2xl font-extrabold">{formatMoney(r.balance)}</span>
          <span className="text-xs text-muted">{r.pending > 0 ? `${formatMoney(r.pending)} pending` : "Kept separate from your Funding wallet"}</span>
        </Card>
        {r.byKind.map((k) => (
          <Card key={k.kind} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">From {kindLabel[k.kind] ?? k.kind}</span>
            <span className="text-xl font-extrabold">{formatMoney(k.amount)}</span>
          </Card>
        ))}
      </section>

      {cfg.realBetting && cfg.giftMax > 0 && (
        <Card id="gift" className="flex flex-col gap-3 p-5">
          <CardTitle>Gift a free bet</CardTitle>
          <GiftCard max={cfg.giftMax * 100} sent={gifts} />
        </Card>
      )}

      {(freeBets.length > 0 || cfg.welcomeFreeBet > 0) && (
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Free bets</CardTitle>
          <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
            A free bet is a stake we pay for. If it wins you keep the winnings (the free bet itself is not paid back). Choose it under &quot;Pay with&quot; in your bet slip.
            {cfg.welcomeFreeBet > 0 && !freeBets.some((f) => f.note === "Welcome free bet") ? ` Make your first deposit of ${formatMoney(cfg.cardMin)} or more to get a ${formatMoney(cfg.welcomeFreeBet)} welcome free bet.` : ""}
          </p>
          {freeBets.length > 0 && (
            <ul className="m-0 list-none p-0">
              {freeBets.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft py-2.5 text-sm first:border-t-0">
                  <span className="min-w-0 flex-1 basis-40 font-bold">{formatMoney(f.amount / 100)}</span>
                  <span className="text-xs text-muted">
                    Total odds {formatOdds(f.minOdds)} or more · {f.status === "available" ? "use by" : "expired"} {formatDateTime(f.expiresAt)}
                  </span>
                  <StatusBadge tone={fbTone[f.status] ?? "neutral"}>{f.status === "available" ? "Ready to use" : f.status === "used" ? "Used" : f.status === "expired" ? "Expired" : "Cancelled"}</StatusBadge>
                </li>
              ))}
            </ul>
          )}
          {freeBets.some((f) => f.status === "available") && (
            <ButtonLink href="/dashboard/sports" size="sm" className="w-fit">
              Use a free bet
            </ButtonLink>
          )}
        </Card>
      )}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-4">
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Read &amp; Earn</CardTitle>
          <p className="m-0 text-sm leading-relaxed text-body">
            Read the day&apos;s articles and earn {cfg.readPoints} points each ({formatMoney(cfg.readPoints * cfg.readPointValue)}), up to {cfg.readDailyLimit} a day.
          </p>
          <ButtonLink href="/dashboard/read-and-earn" size="sm" className="w-fit">
            Start reading
          </ButtonLink>
        </Card>
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Invite friends</CardTitle>
          <p className="m-0 text-sm leading-relaxed text-body">Earn {formatMoney(cfg.referralReward)} for every friend who verifies and makes a deposit.</p>
          <ButtonLink href="/dashboard/referrals" size="sm" variant="outline" className="w-fit">
            Get my link
          </ButtonLink>
        </Card>
      </div>

      <Card className="flex flex-col gap-1 p-5">
        <CardTitle className="mb-2">Reward activity</CardTitle>
        {r.recent.length === 0 ? (
          <p className="m-0 py-4 text-sm text-muted">
            Nothing yet. <Link href="/dashboard/read-and-earn">Read an article</Link> to earn your first reward.
          </p>
        ) : (
          <ul className="m-0 list-none p-0">
            {r.recent.map((x) => (
              <li key={x.ref} className="flex items-center gap-3 border-t border-line-soft py-2.5 text-[13px] first:border-t-0">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{x.description}</span>
                  <span className="text-xs text-muted">
                    <span className="font-mono">{x.ref}</span> · {x.date}
                    {x.status !== "completed" ? ` · ${x.status}` : ""}
                  </span>
                </div>
                <span className={cn("font-bold", x.amount > 0 ? "text-success" : "text-ink")}>{formatSigned(x.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
