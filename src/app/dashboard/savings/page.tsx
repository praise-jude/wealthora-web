import type { Metadata } from "next";
import { FaPiggyBank } from "react-icons/fa6";
import { ClearTargetButton, ReleaseForm, SavePlanForm, WinTargetForm } from "@/components/dashboard/SavingsForms";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatMoney } from "@/lib/format";
import { clockNow } from "@/lib/virtual";
import { requireUser } from "@/server/auth";
import { getPlan, sweepSavings } from "@/server/savings";
import { savingsRules } from "@/server/settings";

export const metadata: Metadata = { title: "Win & Save" };
export const dynamic = "force-dynamic";
const money = (k: number) => formatMoney(k / 100, "NGN", 2);
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Lagos" });

export default async function SavingsPage() {
  const user = await requireUser();
  await sweepSavings(user.id, await savingsRules()).catch(() => 0);
  const plan = await getPlan(user.id);
  const now = clockNow();
  const tomorrow = new Date(now + 86_400_000 + 3_600_000).toISOString().slice(0, 10);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Win &amp; Save</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Keep what you win. Choose a share of every win to put aside in a locked savings pot you can&apos;t bet with, and set a win target that withdraws to your bank
          automatically.
        </p>
      </div>

      <Card className="flex flex-col gap-2 bg-black p-6 text-white">
        <span className="flex items-center gap-2 text-sm text-gray-400">
          <FaPiggyBank className="text-orange" aria-hidden /> Your Win &amp; Save pot
        </span>
        <span className="text-[clamp(28px,4vw,40px)] font-extrabold tabular-nums">{money(plan.saved)}</span>
        <span className="text-sm text-gray-300">
          {plan.pct > 0 ? `${plan.pct}% of every win is saved.` : "Saving is off."}{" "}
          {plan.lockedUntil && !plan.unlocked ? `Locked until ${day(plan.lockedUntil)}.` : plan.saved > 0 ? "Unlocked: you can move it to your wallet." : ""}
        </span>
      </Card>

      {plan.unlocked && plan.saved > 0 && (
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Move savings to your wallet</CardTitle>
          <ReleaseForm max={plan.saved} />
        </Card>
      )}

      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>Save from every win</CardTitle>
        <p className="m-0 text-sm leading-relaxed text-body">
          Works on sports bets, virtuals and games. The saved money stays out of your wallet until the date you choose (you can move the date later, not earlier). Leave the
          date empty to be able to move it back any time.
        </p>
        <SavePlanForm pct={plan.pct} until={plan.lockedUntil ? new Date(new Date(plan.lockedUntil).getTime() + 3_600_000).toISOString().slice(0, 10) : ""} minDate={tomorrow} />
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Win target: withdraw automatically</CardTitle>
          {plan.target ? <ClearTargetButton /> : null}
        </div>
        <p className="m-0 text-sm leading-relaxed text-body">
          When your wallet reaches your target, we request a withdrawal to your bank for you, so a big win doesn&apos;t get bet away. It goes through the usual checks (verified
          KYC, deposits played through) and review.
        </p>
        <WinTargetForm target={plan.target} amount={plan.wdAmount} label={plan.wdLabel} />
      </Card>
    </>
  );
}
