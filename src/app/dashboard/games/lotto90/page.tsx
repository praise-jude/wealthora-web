import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Keno80Game } from "@/components/dashboard/Keno80Game";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { drawFor } from "@/lib/keno80";
import { clockNow } from "@/lib/virtual";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { lotto90 } from "@/server/keno80";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { gameOff } from "@/server/gamecontrols";

export const metadata: Metadata = { title: "Lotto 5/90" };
export const dynamic = "force-dynamic";

export default async function Lotto90Page() {
  const user = await requireUser();
  const cfg = await getSettings();
  // Switched off in Admin → Games → Game controls.
  if (await gameOff("lotto90")) redirect("/dashboard/games?closed=lotto90");
  if (!cfg.realBetting || !cfg.virtualReal) redirect("/dashboard/games");
  const now = clockNow();
  const limits = betLimits(cfg);
  await lotto90.settle(now, limits);
  const lastDraw = drawFor(lotto90.game, now) - 1;
  const [tickets, balance, balls, rg] = await Promise.all([lotto90.mine(user.id), betBalance(user.id, "real"), lotto90.balls(lastDraw, now), getRg(user.id)]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href="/dashboard/games" prefetch={false} className="w-fit text-sm">
          ← All games
        </Link>
        <h1 className="m-0 text-2xl font-extrabold">Lotto 5/90</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          The classic lottery: pick 1 to 5 numbers from 1 to 90. Every 5 minutes 5 balls are drawn for everyone. One number pays 16x, two pay 240x, and all five pay
          100,000x.
        </p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <Keno80Game game="lotto90" initial={{ tickets, balance, last: balls ? { draw: lastDraw, balls } : null }} serverNow={now} limits={{ minStake: limits.minStake, maxStake: limits.maxStake }} />
    </>
  );
}
