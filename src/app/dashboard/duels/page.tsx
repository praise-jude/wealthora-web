import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DuelCodeBox, DuelMaker } from "@/components/dashboard/Duels";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { DUEL_FEE_BPS, duelFixtures, myDuels, sweepDuels } from "@/server/duels";
import { gameOff } from "@/server/gamecontrols";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Challenge a Friend" };
export const dynamic = "force-dynamic";
const money = (kobo: number) => formatMoney(kobo / 100, "NGN", 2);

export default async function DuelsPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  if (await gameOff("duels")) redirect("/dashboard/sports");
  if (!cfg.realBetting) redirect("/dashboard");
  await sweepDuels().catch(() => 0);
  const [fixtures, duels, rg] = await Promise.all([duelFixtures(), myDuels(user.id), getRg(user.id)]);
  const limits = betLimits(cfg);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Challenge a Friend</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Back your team against your paddy, head to head. Pick a match and your result; your friend takes everything else for the same stake. Winner takes both stakes, less a{" "}
          {DUEL_FEE_BPS / 100}% fee. 18+ only.
        </p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Make a challenge</CardTitle>
          <DuelMaker fixtures={fixtures} limits={{ minStake: limits.minStake, maxStake: limits.maxStake }} feeBps={DUEL_FEE_BPS} />
        </Card>
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3 p-5">
            <CardTitle>Got a code?</CardTitle>
            <DuelCodeBox />
          </Card>
          <Card className="flex flex-col gap-3 p-5">
            <CardTitle>My duels</CardTitle>
            {duels.length === 0 ? (
              <p className="m-0 text-sm text-muted">Your challenges will show here.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {duels.map((d) => {
                  const won = d.status === "settled" && d.winnerId === user.id;
                  const lost = d.status === "settled" && !won;
                  return (
                    <li key={d.id}>
                      <Link href={`/dashboard/duels/${d.code}`} prefetch={false} className="flex flex-col gap-1 rounded-md bg-field px-3 py-2 text-sm text-ink no-underline hover:ring-1 hover:ring-orange">
                        <strong>
                          {d.match.home} v {d.match.away}
                        </strong>
                        <span className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                          vs {d.creatorId === user.id ? (d.opponentName ?? "waiting…") : d.creatorName} · {money(d.stake)} each
                          <StatusBadge tone={won ? "success" : lost ? "danger" : "neutral"}>
                            {won ? `Won ${money(d.payout ?? 0)}` : lost ? "Lost" : d.status === "open" ? "Waiting" : d.status === "matched" ? "On" : "Refunded"}
                          </StatusBadge>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
