import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BattleTable } from "@/components/BattleTable";
import { BattlePicker } from "@/components/dashboard/BattlePicker";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatOdds } from "@/lib/betting";
import { formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { battleMatches, battleTable, battleWeek, gradeBattle, myBattlePicks, PICKS_PER_DAY } from "@/server/battle";
import { gameOff } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";
import { clockNow } from "@/lib/virtual";

export const metadata: Metadata = { title: "Tipster Battle" };
export const dynamic = "force-dynamic";

export default async function BattlePage() {
  const user = await requireUser();
  if (await gameOff("battle")) redirect("/dashboard");
  await gradeBattle().catch(() => 0);
  const [cfg, matches, table, mine] = await Promise.all([getSettings(), battleMatches(), battleTable(battleWeek()), myBattlePicks(user.id)]);
  // Picks made since midnight (Lagos) count against today's limit.
  const todayStart = Date.parse(`${new Date(clockNow() + 3_600_000).toISOString().slice(0, 10)}T00:00:00+01:00`);
  const left = Math.max(0, PICKS_PER_DAY - mine.filter((p) => Date.parse(p.createdAt) >= todayStart).length);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Tipster Battle</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Free to play: post up to {PICKS_PER_DAY} picks a day on real matches. A winning pick scores (odds − 1) × 10 points, a losing one −10. Top of the table on
          Sunday night wins{cfg.battlePrize > 0 ? ` ${formatMoney(cfg.battlePrize)} airtime` : " the week"}. No money staked.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Make your picks</CardTitle>
          <BattlePicker matches={matches} left={left} picked={mine.map((p) => p.fixtureId)} />
        </Card>
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3 p-5">
            <CardTitle>This week</CardTitle>
            <BattleTable rows={table} me={user.id} />
          </Card>
          <Card className="flex flex-col gap-3 p-5">
            <CardTitle>My picks</CardTitle>
            {mine.length === 0 ? (
              <p className="m-0 text-sm text-muted">Your picks show here.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {mine.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 rounded-md bg-field px-3 py-2 text-sm">
                    <span className="flex min-w-0 flex-col">
                      <strong>
                        {p.label} @ {formatOdds(p.odds)}
                      </strong>
                      <span className="truncate text-xs text-muted">{p.match}</span>
                    </span>
                    <StatusBadge tone={p.result === "won" ? "success" : p.result === "lost" ? "danger" : "neutral"}>
                      {p.result === "pending" ? "Waiting" : p.result === "void" ? "Void" : `${p.points! > 0 ? "+" : ""}${p.points}`}
                    </StatusBadge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
