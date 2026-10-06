import type { Metadata } from "next";
import { FaFutbol } from "react-icons/fa6";
import { Sportsbook } from "@/components/dashboard/Sportsbook";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { betBalance, listOpenFixtures } from "@/server/betting";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Sports" };

export default async function SportsPage() {
  const user = await requireUser();
  const real = (await getSettings()).realBetting;
  const [fixtures, balance] = await Promise.all([listOpenFixtures(), betBalance(user.id, real ? "real" : "demo")]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 text-2xl font-extrabold">Sports</h1>
          <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">Pick an outcome, set your stake and place the bet. Odds are locked in when your bet is placed. Kick-off times are Nigeria time. 18+ only.</p>
        </div>
        <ButtonLink href="/dashboard/bets" size="sm" variant="outline" shape="lg">
          My bets
        </ButtonLink>
      </div>
      {fixtures.length === 0 ? (
        <EmptyState icon={<FaFutbol />} title="No matches open right now" body="New fixtures are added regularly. Check back soon." />
      ) : (
        <Sportsbook
          balance={balance}
          real={real}
          fixtures={fixtures.map((f) => ({ id: f.id, sport: f.sport, league: f.league, home: f.home, away: f.away, kickoff: formatDateTime(f.startsAt), prices: f.prices }))}
        />
      )}
    </>
  );
}
