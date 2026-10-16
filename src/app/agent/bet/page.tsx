import { looksFor } from "@/server/teamlook";
import type { Metadata } from "next";
import { FaFutbol } from "react-icons/fa6";
import { Sportsbook } from "@/components/dashboard/Sportsbook";
import { compactPrices } from "@/lib/compact";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatDateTime } from "@/lib/format";
import { requireAgent } from "@/server/auth";
import { betBalance, listOpenFixtures } from "@/server/betting";
import { betLimits, getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Place a bet" };

/** Agent counter: place a bet into a customer's account, paid from the agent's own balance. */
export default async function AgentBetPage() {
  const agent = await requireAgent();
  const cfg = await getSettings();
  const real = cfg.realBetting;
  const [fixtures, balance] = await Promise.all([listOpenFixtures(), betBalance(agent.id, real ? "real" : "demo")]);
  const looks = await looksFor(fixtures);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Place a bet for a customer</h1>
        <p className="m-0 max-w-3xl text-sm leading-relaxed text-body">
          Take the stake from the customer in cash, choose their picks, and enter their phone number or email in the slip. The bet goes into <strong>their</strong> account: they see it under My Bets, and if it wins the money is paid into their wallet
          {real ? "" : " (real-money betting is off, so this uses demo money for now)"}. For someone without an account, register them first under Customers.
        </p>
      </div>
      {fixtures.length === 0 ? (
        <EmptyState icon={<FaFutbol />} title="No matches open right now" body="New fixtures are added regularly. Check back soon." />
      ) : (
        <Sportsbook
          forCustomer
          balance={balance}
          real={real}
          limits={betLimits(cfg)}
          boost={cfg.accaBoost}
          boostTop={cfg.accaBoostTop}
          freeBets={[]}
          fixtures={fixtures.map((f) => ({
            id: f.id, sport: f.sport, league: f.league, home: f.home, away: f.away, kickoff: formatDateTime(f.startsAt), startsAt: f.startsAt, look: looks.get(f.id), live: f.live,
            score: f.live && f.liveHome !== null && f.liveAway !== null ? `${f.liveHome}–${f.liveAway}${f.liveNote ? ` · ${f.liveNote}` : ""}` : null,
            ...compactPrices(f.prices),
          }))}
        />
      )}
    </>
  );
}
