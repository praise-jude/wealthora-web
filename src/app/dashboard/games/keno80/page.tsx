import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Keno80Game } from "@/components/dashboard/Keno80Game";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { k80DrawFor } from "@/lib/keno80";
import { clockNow } from "@/lib/virtual";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { k80Balls, myK80, settleK80 } from "@/server/keno80";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { gameOff } from "@/server/gamecontrols";

export const metadata: Metadata = { title: "Keno 80" };
export const dynamic = "force-dynamic";

export default async function Keno80Page() {
  const user = await requireUser();
  const cfg = await getSettings();
  // Switched off in Admin → Games → Game controls.
  if (await gameOff("keno80")) redirect("/dashboard/games?closed=keno80");
  if (!cfg.realBetting || !cfg.virtualReal) redirect("/dashboard/games");
  const now = clockNow();
  const limits = betLimits(cfg);
  await settleK80(now, limits);
  const lastDraw = k80DrawFor(now) - 1;
  const [tickets, balance, balls, rg] = await Promise.all([myK80(user.id), betBalance(user.id, "real"), k80Balls(lastDraw, now), getRg(user.id)]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href="/dashboard/games" prefetch={false} className="w-fit text-sm">
          ← All games
        </Link>
        <h1 className="m-0 text-2xl font-extrabold">Keno 80</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Pick 1 to 10 numbers from 1 to 80. Every 4 minutes 20 balls are drawn for everyone: the more you match, the more you win, up to 10,000x for all 10.
        </p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <Keno80Game initial={{ tickets, balance, last: balls ? { draw: lastDraw, balls } : null }} serverNow={now} limits={{ minStake: limits.minStake, maxStake: limits.maxStake }} />
    </>
  );
}
