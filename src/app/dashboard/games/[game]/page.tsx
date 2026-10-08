import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { WhotGame } from "@/components/dashboard/WhotGame";
import { BaccaratGame, DragonTigerGame, BlackjackGame, HiloGame, PenaltyGame, PokerGame, RouletteGame, ScratchGame } from "@/components/dashboard/CardGames";
import { CoinGame, DiceGame, KenoGame, MinesGame, PlinkoGame, RaceGame, SlotsGame, WheelGame } from "@/components/dashboard/InstantGames";
import { clockNow } from "@/lib/virtual";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { lastCardGame } from "@/server/cards";
import { lastMines } from "@/server/games";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { gameOff } from "@/server/gamecontrols";

export const dynamic = "force-dynamic";

const INFO: Record<string, { name: string; how: string }> = {
  dice: { name: "Dice", how: "Choose a number and whether the roll (0.00 to 99.99) lands under or over it. The smaller your chance, the bigger the payout." },
  plinko: { name: "Plinko", how: "Drop a ball through 8 rows of pegs. Where it lands sets your multiplier: the edges pay up to 5.6x, the middle pays back half." },
  wheel: { name: "Wheel", how: "Spin the 20-segment wheel. Land on a coloured segment to win 1.2x to 6x your stake." },
  mines: { name: "Mines", how: "25 tiles hide gems and mines. Every gem raises your multiplier; cash out whenever you like. Hit a mine and the stake is lost." },
  keno: { name: "Keno", how: "Pick 1 to 10 lucky numbers from 1 to 40. Ten numbers are drawn: the more you match, the more you win, up to 10,000x." },
  slots: { name: "Slots", how: "Spin three reels. Three of a kind pays up to 1000x for 7-7-7, and any two cherries pays too." },
  race: { name: "Horse Racing", how: "Six horses, each with its own odds. Back the winner and watch the race. A new race card every 20 seconds." },
  roulette: { name: "Roulette", how: "European roulette with one zero. Bet on red or black, odd or even, a dozen, a column, or a single number for 36x." },
  hilo: { name: "Hi-Lo", how: "Guess whether the next card is higher or lower (a tie counts for you). Every right guess raises the multiplier; cash out whenever you like." },
  blackjack: { name: "Blackjack", how: "Get closer to 21 than the dealer without going over. Blackjack pays 3 to 2, wins pay 2x, and you can double on your first two cards." },
  baccarat: { name: "Baccarat", how: "Bet on Player, Banker or a Tie. The hand closest to 9 wins. Player pays 2x, Banker 1.95x, Tie 9x." },
  scratch: { name: "Scratch Card", how: "Buy a card and scratch the nine squares. Three of the same amount wins that many times your stake, up to 1000x." },
  penalty: { name: "Penalty Shootout", how: "Take up to five penalties. Beat the keeper and your winnings grow 1.5x a goal; cash out whenever you like." },
  poker: { name: "Video Poker", how: "Jacks or Better. You get five cards: keep the ones you like, draw once, and get paid on the final hand, from a pair of Jacks (1x) to a Royal Flush (800x)." },
  dragon: { name: "Dragon Tiger", how: "One card to the Dragon, one to the Tiger: back the higher card. Dragon or Tiger pays 2x, a Tie pays 12x. Ace is low." },
  whot: { name: "Naija Whot!", how: "The Naija card game against the computer. Match the shape or number; 1 hold on, 2 pick two, 5 pick three, 8 suspension, 14 general market, 20 Whot asks for a shape. Empty your hand first to win 1.8x. If the market finishes, the lower count wins." },
  coin: { name: "Heads or Tails", how: "Call heads or tails and flip. Call it right and win 1.94x your stake." },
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
  // Switched off in Admin → Games → Game controls.
  if (await gameOff(game)) redirect(`/dashboard/games?closed=${game}`);
  if (!cfg.realBetting || !cfg.virtualReal) redirect("/dashboard/games");
  const limits = betLimits(cfg);
  const [balance, rg, mines, hilo, bj, pen, poker, whot] = await Promise.all([
    betBalance(user.id, "real"), getRg(user.id),
    game === "mines" ? lastMines(user.id) : Promise.resolve(null),
    game === "hilo" ? lastCardGame(user.id, "hilo") : Promise.resolve(null),
    game === "blackjack" ? lastCardGame(user.id, "blackjack") : Promise.resolve(null),
    game === "penalty" ? lastCardGame(user.id, "penalty") : Promise.resolve(null),
    game === "poker" ? lastCardGame(user.id, "poker") : Promise.resolve(null),
    game === "whot" ? lastCardGame(user.id, "whot") : Promise.resolve(null),
  ]);
  const serverNow = clockNow();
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
      {game === "keno" && <KenoGame {...props} />}
      {game === "slots" && <SlotsGame {...props} />}
      {game === "race" && <RaceGame {...props} serverNow={serverNow} />}
      {game === "coin" && <CoinGame {...props} />}
      {game === "roulette" && <RouletteGame {...props} />}
      {game === "baccarat" && <BaccaratGame {...props} />}
      {game === "dragon" && <DragonTigerGame {...props} />}
      {game === "poker" && <PokerGame {...props} initial={poker?.status === "open" ? poker : null} />}
      {game === "whot" && <WhotGame {...props} initial={whot?.status === "open" ? whot : null} />}
      {game === "scratch" && <ScratchGame {...props} />}
      {game === "penalty" && <PenaltyGame {...props} initial={pen?.status === "open" ? pen : null} />}
      {game === "hilo" && <HiloGame {...props} initial={hilo?.status === "open" ? hilo : null} />}
      {game === "blackjack" && <BlackjackGame {...props} initial={bj?.status === "open" ? bj : null} />}
    </>
  );
}
