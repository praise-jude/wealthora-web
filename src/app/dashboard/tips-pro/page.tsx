import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FaCheck, FaGem, FaTelegram } from "react-icons/fa6";
import { TipsProPanel } from "@/components/dashboard/TipsProPanel";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireUser } from "@/server/auth";
import { PRO_TIPS_PER_DAY, tipsRecord } from "@/server/aitips";
import { realBalance } from "@/server/betting";
import { aiOff, gameOff } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";
import { hadPro, proUntil, renewalInfo } from "@/server/tipspro";
import { ProTrialButton } from "@/components/dashboard/ProTrialButton";
import { AutoRenewToggle } from "@/components/dashboard/AutoRenewToggle";
import { ProJoinButton } from "@/components/dashboard/ProJoinButton";
import { proChannelLocked } from "@/server/prochannel";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: "AI Tips Pro" };
export const dynamic = "force-dynamic";

export default async function TipsProPage() {
  const user = await requireUser();
  if (await aiOff("tips")) redirect("/dashboard");
  const [until, cfg, balance, record, salesOff] = await Promise.all([proUntil(user.id), getSettings(), realBalance(user.id), tipsRecord(30), gameOff("tips-pro")]);
  // The free trial is offered once, to members who have never had Pro.
  const trial = !until && !salesOff && cfg.proTrialDays > 0 && !(await hadPro(user.id));
  const { on: renew, plan } = await renewalInfo(user.id);
  const locked = until ? await proChannelLocked().catch(() => false) : false;
  const renewPrice = plan === "week" ? cfg.proWeekPrice : plan === "quarter" ? cfg.proQuarterPrice : cfg.proMonthPrice;
  const perks = [
    `Up to ${PRO_TIPS_PER_DAY} extra AI tips a day, picks our AI rates 90% or higher (on very quiet days, its best pick from 85% up). They pay low odds, so most members combine 2–3 in a slip`,
    "The Pro accumulator: the day's 4 likeliest picks in one slip, with its chance",
    "Our private Pro Telegram channel: every tip posted there each morning",
    "Full Live Scores: yesterday and tomorrow, every league table, top scorers and the daily football news",
    "The same honest record: every tip is graded, wins and losses",
  ];
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 flex items-center gap-2 text-2xl font-extrabold">
          <FaGem aria-hidden className="text-orange" /> AI Tips Pro
        </h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Double the daily tips from the Wealthora AI model. Our free tips hit {record.rate === null ? "–" : `${record.rate}%`} over the last 30 days ({record.won} won,{" "}
          {record.lost} lost). Pro tips come from the same model and are graded the same way.
        </p>
      </div>

      {until && (
        <Card className="flex flex-col gap-2 border-orange p-5">
          <strong className="text-lg">
            You&apos;re Pro until {new Date(until).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" })}.
          </strong>
          <div className="flex flex-wrap gap-2">
            <Link href="/tips#pro" className="inline-flex h-10 items-center rounded-lg bg-orange px-4 text-sm font-bold text-white no-underline hover:bg-blue">
              See today&apos;s Pro tips
            </Link>
            {locked ? (
              <ProJoinButton />
            ) : cfg.proTelegramLink && (
              <a href={cfg.proTelegramLink} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#229ED9] px-4 text-sm font-bold text-white no-underline">
                <FaTelegram aria-hidden /> Join the Pro Telegram channel
              </a>
            )}
          </div>
          {!salesOff && renewPrice > 0 && <AutoRenewToggle on={renew} price={`₦${renewPrice.toLocaleString("en-US")} for ${plan === "week" ? "7" : plan === "quarter" ? "90" : "30"} days`} />}
          {(locked || cfg.proTelegramLink) && (
            <span className="text-xs text-muted">
              {locked ? "Your link works only for you: the bot lets in one Telegram account per Pro membership and removes it when Pro ends." : "Please don't share the channel link: it's for Pro members only."}
            </span>
          )}
        </Card>
      )}

      {trial && (
        <Card className="flex flex-col gap-2 border-orange p-5">
          <strong className="text-lg">New here? Try AI Tips Pro free for {cfg.proTrialDays} day{cfg.proTrialDays === 1 ? "" : "s"}.</strong>
          <span className="text-sm text-body">All of Pro, nothing to pay, and nothing is charged when the trial ends. One free trial per member.</span>
          <ProTrialButton days={cfg.proTrialDays} />
        </Card>
      )}

      {!salesOff && cfg.proInviteDays > 0 && (
        <Card className="flex flex-col gap-2 p-5">
          <strong>
            Invite a friend, get {cfg.proInviteDays} free Pro day{cfg.proInviteDays === 1 ? "" : "s"} 💎
          </strong>
          <span className="text-sm text-body">
            When a friend who joins with your link buys Pro for the first time, we add {cfg.proInviteDays} free day{cfg.proInviteDays === 1 ? "" : "s"} to your Pro. No limit on
            friends.
          </span>
          <code className="w-fit max-w-full overflow-x-auto rounded-md bg-field px-3 py-2 text-sm">{`${site.url}/sign-up?ref=${encodeURIComponent(user.referralCode)}`}</code>
          <Link href="/dashboard/referrals" className="w-fit text-sm font-bold">
            Share your link →
          </Link>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>{until ? "Add more Pro days" : "Get Pro"}</CardTitle>
          {salesOff ? (
            <p className="m-0 text-sm text-muted">Pro isn&apos;t on sale right now. Check back soon.</p>
          ) : (
            <TipsProPanel prices={{ week: cfg.proWeekPrice * 100, month: cfg.proMonthPrice * 100, quarter: cfg.proQuarterPrice * 100 }} balance={balance} isPro={Boolean(until)} />
          )}
        </Card>
        <Card className="flex flex-col gap-3 self-start p-5">
          <CardTitle>What you get</CardTitle>
          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
            {perks.map((p) => (
              <li key={p} className="flex gap-2">
                <FaCheck aria-hidden className="mt-1 shrink-0 text-success" /> {p}
              </li>
            ))}
          </ul>
          <p className="m-0 text-xs text-muted">18+. No tip is ever sure, Pro or free. Bet only what you can afford to lose.</p>
          <p className="m-0 text-xs text-muted">
            Pro is for you alone. Pro tips carry your member number, so a shared screenshot shows whose it is. Sharing Pro tips, screenshots or the channel ends your Pro
            without a refund.
          </p>
        </Card>
      </div>
    </>
  );
}
