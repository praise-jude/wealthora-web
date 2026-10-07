import { FaTrophy } from "react-icons/fa6";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatMoney } from "@/lib/format";
import type { AgentRank } from "@/server/agents";

const medal = ["text-[#d4a017]", "text-[#9ca3af]", "text-[#b87333]"];

/**
 * Top agents this month by sales. Agents see first names and initials and their own row highlighted (and their rank if they
 * are outside the top 10); admins see full names and everyone.
 */
export function AgentLeaderboard({ ranks, period, meId, admin, demo }: { ranks: AgentRank[]; period: string; meId?: string; admin?: boolean; demo: boolean }) {
  const shown = admin ? ranks : ranks.slice(0, 10);
  const myRank = meId ? ranks.findIndex((r) => r.agentId === meId) : -1;
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <CardTitle>Top agents · {period}</CardTitle>
        <span className="text-xs text-muted">By sales{demo ? " (demo bets while real money is off)" : ""}, then new customers</span>
      </div>
      {shown.length === 0 ? (
        <p className="m-0 text-sm text-muted">No agents yet.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
          {shown.map((r, i) => (
            <li key={r.agentId} className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md px-3 py-2 text-sm ${r.agentId === meId ? "bg-orange-tint font-bold" : "bg-field"}`}>
              <span className="flex items-center gap-3">
                <span className="w-6 text-muted">{i < 3 ? <FaTrophy className={medal[i]} aria-label={`Number ${i + 1}`} /> : i + 1}</span>
                {r.agentId === meId ? "You" : admin ? r.fullName : r.name}
              </span>
              <span className="flex gap-4 text-xs tabular-nums">
                <span>{formatMoney(r.sales / 100)} sales</span>
                <span className="text-muted">
                  {r.newCustomers} new · {r.customers} customer{r.customers === 1 ? "" : "s"}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
      {!admin && myRank >= 10 && (
        <p className="m-0 text-xs text-muted">
          You&apos;re number {myRank + 1} of {ranks.length} this month. Bring in more customers to climb the board.
        </p>
      )}
    </Card>
  );
}
