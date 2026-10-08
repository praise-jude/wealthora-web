import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Lucky6Game } from "@/components/dashboard/Lucky6Game";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { lottoDrawFor } from "@/lib/games";
import { clockNow } from "@/lib/virtual";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { lottoBalls, myLotto, settleLotto } from "@/server/lotto";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { gameOff } from "@/server/gamecontrols";

export const metadata: Metadata = { title: "Lucky 6" };
export const dynamic = "force-dynamic";

export default async function Lucky6Page() {
  const user = await requireUser();
  const cfg = await getSettings();
  // Switched off in Admin → Games → Game controls.
  if (await gameOff("lucky6")) redirect("/dashboard/games?closed=lucky6");
  if (!cfg.realBetting || !cfg.virtualReal) redirect("/dashboard/games");
  const now = clockNow();
  const limits = betLimits(cfg);
  await settleLotto(now, limits);
  const lastDraw = lottoDrawFor(now) - 1;
  const [tickets, balance, balls, rg] = await Promise.all([myLotto(user.id), betBalance(user.id, "real"), lottoBalls(lastDraw, now), getRg(user.id)]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href="/dashboard/games" prefetch={false} className="w-fit text-sm">
          ← All games
        </Link>
        <h1 className="m-0 text-2xl font-extrabold">Lucky 6</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">Pick 6 lucky numbers from 1 to 48. Every 5 minutes 12 balls are drawn: match 2 or more to win, all 6 for 415x.</p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <Lucky6Game initial={{ tickets, balance, last: balls ? { draw: lastDraw, balls } : null }} serverNow={now} limits={{ minStake: limits.minStake, maxStake: limits.maxStake }} />
    </>
  );
}
