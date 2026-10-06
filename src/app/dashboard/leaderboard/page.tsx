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

export const metadata: Metadata = { title: "Leaderboard" };

/** "Adaeze Okafor" → "Adaeze O." so members never see each other's full names. */
const shortName = (n: string) => {
  const p = n.trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1]![0]}.` : (p[0] ?? "Member");
};

export default async function LeaderboardPage() {
  const user = await requireUser();
  const real = (await getSettings()).realBetting;
  const rows = await leaderboard(real ? "real" : "demo", 7, 20);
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
