import type { Metadata } from "next";
import { FaTrophy } from "react-icons/fa6";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn } from "@/components/ui/cn";
import { K } from "@/lib/betting";
import { formatMoney } from "@/lib/format";
import { getMany } from "@/server/appwrite";
import { requireUser } from "@/server/auth";
import { leaderboard } from "@/server/betting";
import { getSettings } from "@/server/settings";
import { sportsRaceBoard } from "@/server/extras";
import { runHousekeepingSoon } from "@/server/weekly";
import { weekStart } from "@/lib/vip";
import { clockNow } from "@/lib/virtual";
import { formatDateTime } from "@/lib/format";
import { formatOdds } from "@/lib/betting";

export const metadata: Metadata = { title: "Leaderboard" };

/** "Adaeze Okafor" → "Adaeze O." so members never see each other's full names. */
const shortName = (n: string) => {
  const p = n.trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1]![0]}.` : (p[0] ?? "Member");
};

export default async function LeaderboardPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  const real = cfg.realBetting;
  runHousekeepingSoon();
  const week = weekStart(clockNow());
  const prizes = [cfg.sportsFirst, cfg.sportsSecond, cfg.sportsThird];
  const [rows, race] = await Promise.all([leaderboard(real ? "real" : "demo", 7, 20), real && prizes.some((p) => p > 0) ? sportsRaceBoard(week, 10) : Promise.resolve([])]);
  const users = await getMany<{ name: string; disabled: boolean | null }>("users", rows.map((r) => r.userId));
  const list = rows.filter((r) => users.get(r.userId) && !users.get(r.userId)!.disabled);
  const mine = list.findIndex((r) => r.userId === user.id);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 text-2xl font-extrabold">Leaderboard</h1>
          <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
            The members who came out furthest ahead on bets settled in the last 7 days{real ? "" : " (demo money)"}: winnings less stakes. Only first names are shown.
          </p>
        </div>
        <ButtonLink href="/dashboard/sports" size="sm" shape="lg">
          Bet on sports
        </ButtonLink>
      </div>
      {real && prizes.some((p) => p > 0) && (
        <Card className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="flex items-center gap-2 text-lg font-extrabold">
              <FaTrophy className="text-orange" aria-hidden /> Weekly sports prize race
            </span>
            <span className="text-xs text-muted">Ends {formatDateTime(new Date(week + 7 * 86_400_000 - 1000).toISOString())}</span>
          </div>
          <p className="m-0 text-sm text-body">
            The winning bet with the highest odds this week (stake ₦200 or more) takes {formatMoney(prizes[0]!)}
            {prizes[1] ? `, 2nd ${formatMoney(prizes[1])}` : ""}
            {prizes[2] ? `, 3rd ${formatMoney(prizes[2])}` : ""}. Prizes go straight to your wallet on Monday.
          </p>
          {race.length === 0 ? (
            <p className="m-0 text-sm text-muted">No winning bets yet this week. Land a big accumulator to take the lead!</p>
          ) : (
            <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
              {race.map((r, i) => (
                <li key={r.userId} className={cn("flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm", r.userId === user.id ? "bg-orange-tint font-bold" : "bg-field")}>
                  <span>
                    <span className="mr-3 inline-block w-5 text-muted">{i + 1}</span>
                    {r.userId === user.id ? "You" : r.name}
                  </span>
                  <span className="flex items-center gap-3">
                    <strong className="tabular-nums">odds {formatOdds(r.odds)}</strong>
                    {prizes[i] ? <span className="text-xs text-success">{formatMoney(prizes[i]!)}</span> : null}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      )}
      {list.length === 0 ? (
        <EmptyState icon={<FaTrophy />} title="No winners yet this week" body="The board fills up as bets are settled." />
      ) : (
        <Card className="p-2 sm:p-4">
          <ol className="m-0 list-none p-0">
            {list.map((r, i) => (
              <li key={r.userId} className={cn("flex items-center gap-3 border-t border-line-soft px-2 py-3 first:border-t-0 sm:px-3", r.userId === user.id && "rounded-md bg-orange-tint")}>
                <span className={cn("grid size-8 flex-none place-items-center rounded-full text-sm font-extrabold", i < 3 ? "bg-orange text-white" : "bg-page text-body")}>{i + 1}</span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-bold">
                    {shortName(users.get(r.userId)!.name)}
                    {r.userId === user.id && <span className="ml-2 text-xs font-semibold text-orange">You</span>}
                  </span>
                  <span className="text-xs text-muted">
                    {r.wins} won of {r.bets} bet{r.bets === 1 ? "" : "s"} · best payout {formatMoney(r.best / K)}
                  </span>
                </div>
                <span className="text-sm font-extrabold tabular-nums text-success">+{formatMoney(r.profit / K)}</span>
              </li>
            ))}
          </ol>
        </Card>
      )}
      <p className="m-0 text-xs leading-relaxed text-muted">
        {mine === -1 ? "You're not on the board this week. " : ""}Betting is for fun, not a way to make money. Most people lose over time. Set limits that suit you under Safer Gambling.
      </p>
    </>
  );
}
