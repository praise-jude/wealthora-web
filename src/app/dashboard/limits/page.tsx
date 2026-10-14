import type { Metadata } from "next";
import Link from "next/link";
import { FaClock, FaHand, FaSliders } from "react-icons/fa6";
import { BreakForm, LimitRow } from "@/components/dashboard/RgForms";
import { RealityForm } from "@/components/dashboard/RealityForm";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { EXCLUSION_DAYS, getRg, LIMIT_KEYS, LIMIT_LABEL, realityMinutes, TIMEOUT_DAYS, type LimitKey } from "@/server/rg";

export const metadata: Metadata = { title: "Safer Gambling" };

const help: Record<LimitKey, string> = {
  deposit_day: "The most you can deposit in any 24 hours.",
  deposit_week: "The most you can deposit in any 7 days.",
  deposit_month: "The most you can deposit in any 30 days.",
  stake_day: "The most you can put on bets in any 24 hours.",
  loss_week: "Once your bets in any 7 days have cost you this much (stakes less winnings), you can't place more until some of it drops out.",
};
const dayLabel: Record<number, string> = { 1: "24 hours", 7: "7 days", 30: "30 days", 183: "6 months", 365: "1 year", 1825: "5 years" };
const money = (kobo: number) => formatMoney(kobo / 100);

export default async function LimitsPage() {
  const user = await requireUser();
  const [rg, reality] = await Promise.all([getRg(user.id), realityMinutes(user.id)]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Safer gambling</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Betting should be fun and affordable. These tools are yours to set: limits on what you deposit, stake and lose, and breaks from betting when you want one. 18+ only.
        </p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />

      <Card className="flex flex-col p-[22px]">
        <CardTitle className="mb-1 flex items-center gap-2">
          <FaSliders className="text-orange" aria-hidden />
          My limits
        </CardTitle>
        <ul className="m-0 list-none p-0">
          {LIMIT_KEYS.map((k) => {
            const p = rg.pending[k];
            return (
              <LimitRow
                key={k}
                limitKey={k}
                label={LIMIT_LABEL[k]}
                help={help[k]}
                current={rg.limits[k] === null ? null : money(rg.limits[k]!)}
                pending={p ? `${p.value === null ? "This limit will be removed" : `This limit will go up to ${money(p.value)}`} on ${formatDateTime(p.at)}. To cancel that, set the limit to its current amount again.` : null}
              />
            );
          })}
        </ul>
      </Card>

      <Card className="flex flex-col gap-3 p-[22px]">
        <CardTitle className="flex items-center gap-2">
          <FaClock className="text-orange" aria-hidden />
          Reality check
        </CardTitle>
        <p className="m-0 text-sm text-body">A reminder pops up while you play, showing how long you&apos;ve been on and what today has won or cost you. Pick how often:</p>
        <RealityForm minutes={reality} />
      </Card>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,360px),1fr))] items-start gap-4">
        <Card className="flex flex-col gap-4 p-[22px]">
          <CardTitle className="flex items-center gap-2">
            <FaClock className="text-orange" aria-hidden />
            Take a time-out
          </CardTitle>
          <p className="m-0 text-sm leading-relaxed text-body">A short break. You can&apos;t bet or deposit until it ends, then your account works as before.</p>
          {rg.excludeKind === "exclusion" ? (
            <p className="m-0 text-sm text-muted">Your self-exclusion is already running.</p>
          ) : (
            <BreakForm kind="timeout" running={rg.excluded} options={TIMEOUT_DAYS.map((d) => ({ days: d, label: dayLabel[d] ?? `${d} days` }))} />
          )}
        </Card>

        <Card className="flex flex-col gap-4 p-[22px]">
          <CardTitle className="flex items-center gap-2">
            <FaHand className="text-danger" aria-hidden />
            Exclude myself
          </CardTitle>
          <p className="m-0 text-sm leading-relaxed text-body">
            If betting is no longer fun, or you are worried about how much you bet, you can lock yourself out for a long time. Nobody can lift it early, including our team.
          </p>
          <BreakForm kind="exclusion" running={rg.excluded} options={EXCLUSION_DAYS.map((d) => ({ days: d, label: dayLabel[d] ?? `${d} days` }))} />
        </Card>
      </div>

      <Card className="flex flex-col gap-2 p-[22px] text-sm leading-relaxed text-body">
        <CardTitle>Signs it may be time for a break</CardTitle>
        <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
          <li>Betting more than you planned, or with money meant for bills, rent or school fees.</li>
          <li>Chasing losses: raising your stakes to win back what you lost.</li>
          <li>Hiding your betting from family or friends, or borrowing to bet.</li>
          <li>Feeling anxious, angry or low when you can&apos;t bet.</li>
        </ul>
        <p className="m-0">
          If any of these sound familiar, set a limit or take a break above, and talk to someone you trust. More in our <Link href="/legal/responsible-gambling">Responsible Gambling</Link> page, or{" "}
          <Link href="/dashboard/support">message our team</Link>.
        </p>
      </Card>
    </>
  );
}
