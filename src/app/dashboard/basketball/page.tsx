import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BasketballGame } from "@/components/dashboard/BasketballGame";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatOdds } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import { bbMatchesFor, bbOdds } from "@/lib/vbasket";
import { clockNow, kickoffOf, roundAt } from "@/lib/virtual";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { bbResultsFor, myBasketBets, settleBasket } from "@/server/vbasket";
import { gameOff } from "@/server/gamecontrols";

export const metadata: Metadata = { title: "Virtual Basketball" };
export const dynamic = "force-dynamic";
const money = (kobo: number) => formatMoney(kobo / 100, "NGN", 2);

export default async function BasketballPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  // Switched off in Admin → Games → Game controls.
  if (await gameOff("basketball")) redirect("/dashboard/games?closed=basketball");
  if (!cfg.realBetting || !cfg.virtualReal) redirect("/dashboard/games");
  const now = clockNow();
  await settleBasket(now);
  const round = roundAt(now);
  const prev = bbMatchesFor(round - 1);
  const [balance, bets, rg, results] = await Promise.all([betBalance(user.id, "real"), myBasketBets(user.id), getRg(user.id), bbResultsFor(round - 1, now)]);
  const limits = betLimits(cfg);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Virtual Basketball</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">Six computer-simulated games every 3 minutes. Pick the winner or the total points, and watch the round play out. Teams are made up. 18+ only.</p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <BasketballGame
        round={round}
        tipoff={kickoffOf(round)}
        games={bbMatchesFor(round).map((m) => ({ home: m.home, away: m.away, line: m.line, odds: bbOdds(m) }))}
        prevTipoff={kickoffOf(round - 1)}
        played={results ? prev.map((m, i) => ({ home: m.home, away: m.away, result: results[i]! })) : []}
        serverNow={now}
        balance={balance}
        limits={{ minStake: limits.minStake, maxStake: limits.maxStake, maxPayout: limits.maxPayout }}
      />
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>My basketball bets</CardTitle>
        {bets.length === 0 ? (
          <p className="m-0 text-sm text-muted">No basketball bets yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {bets.map((b) => (
              <li key={b.ref} className="flex flex-col gap-1.5 rounded-lg bg-field p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted">
                    {b.ref} · {formatDateTime(b.createdAt)} · stake {money(b.stake)} · odds {formatOdds(b.odds)}
                  </span>
                  <StatusBadge tone={b.status === "won" ? "success" : b.status === "lost" ? "danger" : "info"}>
                    {b.status === "won" ? `Won ${money(b.payout ?? 0)}` : b.status === "lost" ? "Lost" : `Pays ${money(b.potential)}`}
                  </StatusBadge>
                </div>
                {b.picks.map((p, i) => (
                  <span key={i} className="flex justify-between gap-3">
                    <span>
                      {p.won === null ? "•" : p.won ? "✓" : "✗"} {p.label} <span className="text-xs text-muted">{p.match}</span>
                    </span>
                    <span className="font-semibold tabular-nums">{formatOdds(p.odds)}</span>
                  </span>
                ))}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
