import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LiveWheelGame } from "@/components/dashboard/LiveWheelGame";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { lwSpinFor } from "@/lib/livewheel";
import { clockNow } from "@/lib/virtual";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { lwHistory, lwResult, myLw, settleLw } from "@/server/livewheel";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { gameOff } from "@/server/gamecontrols";

export const metadata: Metadata = { title: "Live Wheel" };
export const dynamic = "force-dynamic";

export default async function LiveWheelPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  // Switched off in Admin → Games → Game controls.
  if (await gameOff("livewheel")) redirect("/dashboard/games?closed=livewheel");
  if (!cfg.realBetting || !cfg.virtualReal) redirect("/dashboard/games");
  const now = clockNow();
  await settleLw(now);
  const lastSpin = lwSpinFor(now) - 1;
  const [tickets, balance, history, seg, rg] = await Promise.all([myLw(user.id), betBalance(user.id, "real"), lwHistory(15, now), lwResult(lastSpin, now), getRg(user.id)]);
  const limits = betLimits(cfg);

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href="/dashboard/games" prefetch={false} className="w-fit text-sm">
          ← All games
        </Link>
        <h1 className="m-0 text-2xl font-extrabold">Live Wheel</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          One big wheel spins every 2 minutes for everyone. Bet on 2x, 4x, 6x, 12x or 24x: if the wheel stops on your value, you win that many times your stake.
        </p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <LiveWheelGame initial={{ tickets, balance, history, last: seg === null ? null : { spin: lastSpin, segment: seg } }} serverNow={now} limits={{ minStake: limits.minStake, maxStake: limits.maxStake }} />
    </>
  );
}
