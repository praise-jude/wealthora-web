import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { DiceGame, MinesGame, PlinkoGame, WheelGame } from "@/components/dashboard/InstantGames";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { lastMines } from "@/server/games";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

const INFO: Record<string, { name: string; how: string }> = {
  dice: { name: "Dice", how: "Choose a number and whether the roll (0.00 to 99.99) lands under or over it. The smaller your chance, the bigger the payout." },
  plinko: { name: "Plinko", how: "Drop a ball through 8 rows of pegs. Where it lands sets your multiplier: the edges pay up to 5.6x, the middle pays back half." },
  wheel: { name: "Wheel", how: "Spin the 20-segment wheel. Land on a coloured segment to win 1.2x to 6x your stake." },
  mines: { name: "Mines", how: "25 tiles hide gems and mines. Every gem raises your multiplier; cash out whenever you like. Hit a mine and the stake is lost." },
};

export async function generateMetadata({ params }: PageProps<"/dashboard/games/[game]">): Promise<Metadata> {
  const { game } = await params;
  return { title: INFO[game]?.name ?? "Games" };
}

export default async function GamePage({ params }: PageProps<"/dashboard/games/[game]">) {
  const { game } = await params;
  const info = INFO[game];
  if (!info) notFound();
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting || !cfg.virtualReal) redirect("/dashboard/games");
  const limits = betLimits(cfg);
  const [balance, rg, mines] = await Promise.all([betBalance(user.id, "real"), getRg(user.id), game === "mines" ? lastMines(user.id) : Promise.resolve(null)]);
  const props = { balance, limits: { minStake: limits.minStake, maxStake: limits.maxStake } };

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href="/dashboard/games" prefetch={false} className="w-fit text-sm">
          ← All games
        </Link>
        <h1 className="m-0 text-2xl font-extrabold">{info.name}</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">{info.how}</p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      {game === "dice" && <DiceGame {...props} />}
      {game === "plinko" && <PlinkoGame {...props} />}
      {game === "wheel" && <WheelGame {...props} />}
      {game === "mines" && <MinesGame {...props} initial={mines} />}
    </>
  );
}
