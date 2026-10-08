import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AyoGame } from "@/components/dashboard/AyoGame";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatOdds } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import { ayMatchesFor, ayOdds } from "@/lib/vayo";
import { clockNow, kickoffOf, roundAt } from "@/lib/virtual";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { ayResultsFor, myAyoBets, settleAyo } from "@/server/vayo";
import { gameOff } from "@/server/gamecontrols";

export const metadata: Metadata = { title: "Ayo Showdown" };
export const dynamic = "force-dynamic";
const money = (kobo: number) => formatMoney(kobo / 100, "NGN", 2);

export default async function AyoPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  // Switched off in Admin → Games → Game controls.
  if (await gameOff("ayo")) redirect("/dashboard/games?closed=ayo");
  if (!cfg.realBetting || !cfg.virtualReal) redirect("/dashboard/games");
  const now = clockNow();
  await settleAyo(now);
  const round = roundAt(now);
  const prev = ayMatchesFor(round - 1);
  const [balance, bets, rg, results] = await Promise.all([betBalance(user.id, "real"), myAyoBets(user.id), getRg(user.id), ayResultsFor(round - 1, now)]);
  const limits = betLimits(cfg);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Ayo Showdown</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">Ayo, the Yoruba seed game, played by four pairs of masters every 3 minutes. Back the winner, a 24–24 draw, or the winning margin in seeds, then watch the seeds pile up. Players are made up. 18+ only.</p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <AyoGame
        round={round}
        start={kickoffOf(round)}
        matches={ayMatchesFor(round).map((m) => ({ home: m.home, away: m.away, odds: ayOdds(m) }))}
        prevStart={kickoffOf(round - 1)}
        played={results ? prev.map((m, i) => ({ home: m.home, away: m.away, result: results[i]! })) : []}
        serverNow={now}
        balance={balance}
        limits={{ minStake: limits.minStake, maxStake: limits.maxStake, maxPayout: limits.maxPayout }}
      />
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>My Ayo bets</CardTitle>
        {bets.length === 0 ? (
          <p className="m-0 text-sm text-muted">No Ayo bets yet.</p>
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
