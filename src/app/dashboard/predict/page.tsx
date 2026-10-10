import type { Metadata } from "next";
import { FaBullseye } from "react-icons/fa6";
import { PredictForm } from "@/components/dashboard/PredictForm";
import { Card, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { currentRound, leaderboard, myPicks } from "@/server/predict";

export const metadata: Metadata = { title: "Predict & Win" };

const badge: Record<string, [Tone, string]> = {
  open: ["success", "Taking picks"],
  closed: ["warning", "Picks locked · matches in play"],
  finished: ["info", "All results in"],
  paid: ["neutral", "Prize paid"],
};

export default async function PredictPage() {
  const user = await requireUser();
  const round = await currentRound();

  if (!round)
    return (
      <>
        <h1 className="m-0 text-2xl font-extrabold">Predict &amp; Win</h1>
        <EmptyState icon={<FaBullseye />} title="No round right now" body="A new free round starts soon. Predict the results of the week's big matches and win a prize." />
      </>
    );

  const [picks, board] = await Promise.all([myPicks(round.id, user.id), leaderboard(round, 20)]);
  const decided = round.matches.filter((m) => m.result).length;
  const me = board.findIndex((b) => b.userId === user.id);
  const [tone, label] = badge[round.status] ?? ["neutral", round.status];
  const jackpot = round.entryFee > 0;
  const fee = formatMoney(round.entryFee / 100);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Predict &amp; Win</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          {jackpot ? `Jackpot round: ${fee} to enter.` : "Free to play."} Pick the result of every match: 1 home win, X draw, 2 away win. One point for each one you get right. 18+ only.
        </p>
      </div>

      <Card className="flex flex-col gap-3 bg-black p-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-lg font-extrabold">{round.title}</span>
          <StatusBadge tone={tone}>{label}</StatusBadge>
        </div>
        <span className="text-2xl font-extrabold text-orange">{jackpot ? `Jackpot ${formatMoney(round.pool / 100)}` : round.prize}{round.airtime ? " (airtime)" : ""}</span>
        {round.sponsor && <span className="text-sm text-muted">Sponsored by {round.sponsor}</span>}
        {jackpot && (
          <span className="text-sm text-gray-300">
            {round.guarantee > 0 && `Guaranteed at least ${formatMoney(round.guarantee / 100)}. `}The pool grows with every entry{round.housePct ? ` (${100 - round.housePct}% of each fee goes in)` : ""}.
          </span>
        )}
        <span className="text-sm text-gray-300">
          {round.editable ? `Picks close at the first kick-off: ${formatDateTime(round.closesAt)}.` : `${decided} of ${round.matches.length} results in.`} {round.entries} player{round.entries === 1 ? "" : "s"}.
          {" "}Top scorers share the {jackpot ? "jackpot" : "prize"}.
        </span>
      </Card>

      <PredictForm
        roundId={round.id}
        editable={round.editable}
        initial={picks}
        entryFee={jackpot ? fee : ""}
        matches={round.matches.map((m) => ({ id: m.id, home: m.home, away: m.away, league: m.league, kickoff: formatDateTime(m.startsAt), result: m.result, void: m.void, score: m.score }))}
      />

      {!round.editable && (
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Leaderboard</CardTitle>
          {board.length === 0 ? (
            <p className="m-0 text-sm text-muted">Nobody entered this round.</p>
          ) : (
            <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
              {board.map((b, i) => (
                <li key={b.userId} className={`flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm ${b.userId === user.id ? "bg-orange-tint font-bold" : "bg-field"}`}>
                  <span>
                    <span className="mr-3 inline-block w-6 text-muted">{i + 1}</span>
                    {b.userId === user.id ? "You" : b.name}
                  </span>
                  <span className="tabular-nums">
                    {b.score} / {decided}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {me < 0 && Object.keys(picks).length > 0 && <p className="m-0 text-xs text-muted">You&apos;re outside the top 20 right now.</p>}
        </Card>
      )}
      <p className="m-0 text-xs leading-relaxed text-muted">
        {jackpot
          ? "One entry per member; the fee is taken once and picks can be changed free until the first kick-off. If the round is cancelled every fee is refunded. "
          : "Free to enter, no purchase needed, one entry per member. "}
        Cancelled or postponed matches score no points for anyone. Ties share the {jackpot ? "jackpot" : "prize"} equally. Winnings go to your {jackpot ? "wallet" : "Reward wallet"}.
      </p>
    </>
  );
}
