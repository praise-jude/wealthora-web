import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { GameArt } from "@/components/dashboard/GameArt";
import { FaClover, FaDragon, FaGem, FaShapes, FaWandMagicSparkles } from "react-icons/fa6";
import { GiCardAceSpades, GiPokerHand, GiTwoCoins } from "react-icons/gi";
import { FaBus, FaDiceFive, FaSeedling, FaHandFist, FaPlane, FaTableTennisPaddleBall } from "react-icons/fa6";
import { FaFutbol as FaBall, FaTicket, FaBasketball, FaDog, FaHorseHead, FaTrophy as FaTrophyIcon } from "react-icons/fa6";
import { FaArrowsUpDown, FaBomb, FaCircleDot, FaDharmachakra, FaDice, FaFutbol, FaHorse, FaRocket, FaSpinner, FaTableCells, Fa7 } from "react-icons/fa6";
import { BigWinsTicker, FreeSpinCard, JackpotBanner, TournamentCard } from "@/components/dashboard/GamesExtras";
import { Card, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { K } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import { formatMult } from "@/lib/games";
import { requireUser } from "@/server/auth";
import { bigWins, jackpotAmount, spinStatus, tournamentBoard } from "@/server/extras";
import { runHousekeepingSoon } from "@/server/weekly";
import { gameHistory } from "@/server/games";
import { weekStart } from "@/lib/vip";
import { clockNow } from "@/lib/virtual";
import { getSettings } from "@/server/settings";
import { getGameControls } from "@/server/gamecontrols";
import { gameKeyOf, gameName } from "@/lib/gamecontrols";
import { getLang } from "@/server/lang";
import { fill, memberDict } from "@/lib/i18n/member";

export const metadata: Metadata = { title: "Games" };
export const dynamic = "force-dynamic";

const money = (kobo: number) => formatMoney(kobo / K, "NGN", 2);

const LIST: { href: string; name: string; blurb: string; icon: ReactNode; tag: string }[] = [
  { href: "/dashboard/rocket", name: "Rocket", blurb: "Cash out before the rocket flies away. Up to 1000x.", icon: <FaRocket />, tag: "Live rounds" },
  { href: "/dashboard/danfo", name: "Danfo Rush", blurb: "Lagos crash game: jump off the danfo before LASTMA stops it!", icon: <FaBus />, tag: "New · up to 1000x" },
  { href: "/dashboard/jet", name: "Jet", blurb: "A second crash game with its own rounds. Cash out before the jet flies away.", icon: <FaPlane />, tag: "Up to 1000x" },
  { href: "/dashboard/games/mines", name: "Mines", blurb: "Find the gems, dodge the mines, cash out any time.", icon: <FaBomb />, tag: "Up to 24x+" },
  { href: "/dashboard/games/livewheel", name: "Live Wheel", blurb: "One big wheel for everyone, every 2 minutes.", icon: <FaSpinner />, tag: "Up to 24x" },
  { href: "/dashboard/games/keno80", name: "Keno 80", blurb: "Pick up to 10 of 80. 20 balls drawn every 4 minutes.", icon: <FaTableCells />, tag: "Up to 10,000x" },
  { href: "/dashboard/games/lotto90", name: "Lotto 5/90", blurb: "The classic lottery: pick up to 5 of 90. 5 balls every 5 minutes.", icon: <FaTicket />, tag: "Up to 100,000x" },
  { href: "/dashboard/games/lucky6", name: "Lucky 6", blurb: "Pick 6 numbers. 12 balls drawn every 5 minutes.", icon: <FaClover />, tag: "Up to 415x" },
  { href: "/dashboard/games/penalty", name: "Penalty Shootout", blurb: "Beat the keeper five times. Each goal grows your win 1.5x.", icon: <FaBall />, tag: "Up to 7.3x" },
  { href: "/dashboard/games/scratch", name: "Scratch Card", blurb: "Scratch nine squares. Match three amounts to win.", icon: <FaWandMagicSparkles />, tag: "Up to 1000x" },
  { href: "/dashboard/games/whot", name: "Naija Whot!", blurb: "The card game everybody knows: beat the computer at Whot and win 1.8x. Pick two, general market, I need!", icon: <FaShapes />, tag: "New · 1.8x" },
  { href: "/dashboard/games/poker", name: "Video Poker", blurb: "Jacks or Better: hold, draw, win up to 800x.", icon: <GiPokerHand />, tag: "Royal 800x" },
  { href: "/dashboard/games/dragon", name: "Dragon Tiger", blurb: "One card each. Back the higher card. Seconds per round.", icon: <FaDragon />, tag: "Tie 12x" },
  { href: "/dashboard/games/baccarat", name: "Baccarat", blurb: "Player, Banker or Tie. Closest to 9 wins.", icon: <FaGem />, tag: "Tie 9x" },
  { href: "/dashboard/games/blackjack", name: "Blackjack", blurb: "Beat the dealer to 21. Blackjack pays 3 to 2.", icon: <GiCardAceSpades />, tag: "Classic" },
  { href: "/dashboard/games/roulette", name: "Roulette", blurb: "European wheel: red, black, dozens or a single number.", icon: <FaDharmachakra />, tag: "Up to 36x" },
  { href: "/dashboard/games/hilo", name: "Hi-Lo", blurb: "Higher or lower? Build a run and cash out.", icon: <FaArrowsUpDown />, tag: "No limit" },
  { href: "/dashboard/games/race", name: "Horse Racing", blurb: "Back the winner of a six-horse race and watch it run.", icon: <FaHorse />, tag: "Odds to 19x" },
  { href: "/dashboard/games/slots", name: "Slots", blurb: "Spin three reels. 7-7-7 pays 1000x.", icon: <Fa7 />, tag: "Up to 1000x" },
  { href: "/dashboard/games/keno", name: "Keno", blurb: "Pick your lucky numbers. Match 10 for 10,000x.", icon: <FaTableCells />, tag: "Up to 10,000x" },
  { href: "/dashboard/games/plinko", name: "Plinko", blurb: "Drop the ball and watch it bounce to a multiplier.", icon: <FaCircleDot />, tag: "Up to 5.6x" },
  { href: "/dashboard/games/dice", name: "Dice", blurb: "Pick your chance: roll over or under your number.", icon: <FaDice />, tag: "Up to 48.5x" },
  { href: "/dashboard/games/wheel", name: "Wheel", blurb: "Spin the wheel for up to 6x your stake.", icon: <FaSpinner />, tag: "Up to 6x" },
  { href: "/dashboard/games/coin", name: "Heads or Tails", blurb: "Call it and flip. The simplest bet there is.", icon: <GiTwoCoins />, tag: "1.94x" },
  { href: "/dashboard/cup", name: "Virtual Nations Cup", blurb: "16 African nations, a full tournament every 18 minutes.", icon: <FaTrophyIcon />, tag: "New cup every 18 min" },
  { href: "/dashboard/racing/ludo", name: "Ludo Race", blurb: "Red, Green, Yellow or Blue? Back a colour to bring its piece home first. Every 2 minutes.", icon: <FaDiceFive />, tag: "New · every 2 min" },
  { href: "/dashboard/racing/dogs", name: "Virtual Greyhounds", blurb: "Six dogs, a new race every 2 minutes. Win or place.", icon: <FaDog />, tag: "Every 2 min" },
  { href: "/dashboard/racing/horses", name: "Virtual Horse Racing", blurb: "Eight runners every 3 minutes. Back a winner or a place.", icon: <FaHorseHead />, tag: "Every 3 min" },
  { href: "/dashboard/tennis", name: "Virtual Tennis", blurb: "Four matches every 3 minutes. Winner or exact set score.", icon: <FaTableTennisPaddleBall />, tag: "Every 3 min" },
  { href: "/dashboard/ayo", name: "Ayo Showdown", blurb: "The Yoruba seed game: back the Ayo master who captures more seeds. Every 3 minutes.", icon: <FaSeedling />, tag: "New · every 3 min" },
  { href: "/dashboard/boxing", name: "Virtual Boxing", blurb: "Four fights every 3 minutes. Winner, knockout or points.", icon: <FaHandFist />, tag: "Every 3 min" },
  { href: "/dashboard/basketball", name: "Virtual Basketball", blurb: "Six games every 3 minutes. Pick winners or total points.", icon: <FaBasketball />, tag: "Every 3 min" },
  { href: "/dashboard/instant", name: "Instant Virtuals", blurb: "Your own 8 matches, played the moment you press Play.", icon: <FaFutbol />, tag: "No waiting" },
  { href: "/dashboard/virtual", name: "Virtual Football", blurb: "A new round of 8 matches every 3 minutes.", icon: <FaFutbol />, tag: "Every 3 min" },
];
const NAMES: Record<string, string> = {
  dice: "Dice", plinko: "Plinko", wheel: "Wheel", mines: "Mines", keno: "Keno", slots: "Slots", race: "Horse Racing", coin: "Heads or Tails", roulette: "Roulette", hilo: "Hi-Lo", blackjack: "Blackjack", baccarat: "Baccarat", scratch: "Scratch Card", penalty: "Penalty Shootout", lucky6: "Lucky 6", poker: "Video Poker", whot: "Naija Whot!", specials: "Specials", keno80: "Keno 80", lotto90: "Lotto 5/90", dragon: "Dragon Tiger", livewheel: "Live Wheel",
};

export default async function GamesPage({ searchParams }: PageProps<"/dashboard/games">) {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting || !cfg.virtualReal)
    return (
      <>
        <h1 className="m-0 text-2xl font-extrabold">Games</h1>
        <EmptyState icon={<FaDice />} title="Games are coming soon" body="Rocket, Mines, Horse Racing, Slots, Keno and more open here soon. Check back shortly." />
      </>
    );
  const t = memberDict(await getLang()).games;
  const { closed } = await searchParams;
  const controls = await getGameControls();
  const shown = LIST.filter((g) => !controls[gameKeyOf(g.href)]?.off);
  const prizes = [cfg.tournamentFirst, cfg.tournamentSecond, cfg.tournamentThird].map((n) => n * 100);
  // Weekly prizes and timed games are settled by the first visit after they are due too (once: fixed ids).
  runHousekeepingSoon();
  const week = weekStart(clockNow());
  const [history, jackpot, wins, spin, board] = await Promise.all([
    gameHistory(user.id, 15), jackpotAmount(cfg.jackpotSeed * 100), bigWins(20), spinStatus(user.id, cfg.dailySpinBase * 100), tournamentBoard(week, 10),
  ]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">{t.title}</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">{t.intro}</p>
      </div>
      {typeof closed === "string" && /^[a-z0-9]{1,20}$/.test(closed) && (
        <p role="status" className="m-0 rounded-lg border border-line bg-field px-4 py-3 text-sm text-body">
          {gameName(closed)} is closed for now. Try one of the other games below.
        </p>
      )}
      <BigWinsTicker wins={wins} />
      <JackpotBanner amount={jackpot} />
      <FreeSpinCard status={spin} />
      <section aria-label="Games" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,160px),1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]">
        {shown.map((g) => (
          <Link key={g.href} href={g.href} prefetch={false} className="group flex flex-col overflow-hidden rounded-2xl bg-card text-ink no-underline shadow-card ring-1 ring-line transition hover:-translate-y-0.5 hover:ring-2 hover:ring-orange">
            <GameArt game={g.href.split("/").pop()!} icon={g.icon} name={g.name} tag={g.tag} />
            <span className="flex items-center justify-between gap-2 p-2.5 sm:p-3">
              <span className="hidden text-xs leading-snug text-muted sm:line-clamp-2">{t.blurbs[g.href.split("/").pop()!] ?? g.blurb}</span>
              <span className="w-full flex-none rounded-full bg-orange px-3 py-1.5 text-center text-xs font-bold text-white sm:w-auto sm:py-1">{t.play.replace(/\s*→\s*$/, "")}</span>
            </span>
          </Link>
        ))}
      </section>
      <TournamentCard rows={board} prizes={prizes} me={user.id} endsAt={formatDateTime(new Date(week + 7 * 86_400_000 - 1000).toISOString())} />
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>{t.recent}</CardTitle>
        {history.length === 0 ? (
          <p className="m-0 text-sm text-muted">{t.none}</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {history.map((h) => (
              <li key={h.ref} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-field p-3 text-sm">
                <span className="flex flex-col">
                  <span className="font-semibold">
                    {NAMES[h.game]} <span className="text-xs font-normal text-muted">· {h.detail}</span>
                  </span>
                  <span className="text-xs text-muted">
                    {h.ref} · {formatDateTime(h.createdAt)} · {t.stake} {money(h.stake)}
                  </span>
                </span>
                <StatusBadge tone={h.payout > 0 ? "success" : "danger"}>{h.payout > 0 ? `${fill(t.won, { amount: money(h.payout) })} · ${formatMult(h.mult)}` : t.lost}</StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
