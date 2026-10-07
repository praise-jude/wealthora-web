import type { Metadata } from "next";
import { NewRoundForm, RoundButtons } from "@/components/admin/PredictAdmin";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { eligibleMatches, leaderboard, listRounds } from "@/server/predict";

export const metadata: Metadata = { title: "Predict & Win" };

const badge: Record<string, [Tone, string]> = {
  open: ["success", "Taking picks"],
  closed: ["warning", "Matches in play"],
  finished: ["info", "Ready to pay"],
  paid: ["neutral", "Paid"],
  cancelled: ["danger", "Cancelled"],
};

export default async function AdminPredictPage() {
  await requireAdmin("rewards.manage");
  const [rounds, matches] = await Promise.all([listRounds(10), eligibleMatches()]);
  const boards = await Promise.all(rounds.map((r) => (r.status === "cancelled" ? Promise.resolve([]) : leaderboard(r, 5))));

  return (
    <>
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Start a round</CardTitle>
        <NewRoundForm matches={matches.map((m) => ({ id: m.id, label: m.label, kickoff: formatDateTime(m.startsAt) }))} />
      </Card>
      <Card className="flex flex-col gap-1 p-5">
        <CardTitle>Rounds</CardTitle>
        {rounds.length === 0 ? (
          <p className="m-0 py-4 text-sm text-muted">No rounds yet.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {rounds.map((r, i) => {
              const [tone, text] = badge[r.status] ?? ["neutral", r.status];
              const decided = r.matches.filter((m) => m.result).length;
              return (
                <li key={r.id} className="flex flex-col gap-3 border-t border-line-soft py-4 first:border-t-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-col gap-0.5">
                      <span className="font-bold">{r.title}</span>
                      <span className="text-xs text-muted">
                        {r.entryFee
                          ? `Jackpot · entry ${formatMoney(r.entryFee / 100)} · house ${r.housePct}% · pool ${formatMoney(r.pool / 100)}${r.guarantee ? ` (guaranteed ${formatMoney(r.guarantee / 100)})` : ""}`
                          : `${r.prize}${r.prizeAmount ? ` · pays ${formatMoney(r.prizeAmount / 100)}` : " · described only"}`} · {r.matches.length} matches · {r.entries} player
                        {r.entries === 1 ? "" : "s"} · closes {formatDateTime(r.closesAt)} · {decided}/{r.matches.length} results in
                      </span>
                    </div>
                    <StatusBadge tone={tone}>{text}</StatusBadge>
                  </div>
                  {boards[i]!.length > 0 && <span className="text-xs text-body">Top: {boards[i]!.map((b) => `${b.name} ${b.score}`).join(" · ")}</span>}
                  <RoundButtons id={r.id} canPay={r.status === "finished" && r.pool > 0} canCancel={r.status === "open" || r.status === "closed" || r.status === "finished"} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
