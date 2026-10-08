import type { Metadata } from "next";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { VirtualGame } from "@/components/dashboard/VirtualGame";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatOdds, K } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import { clockNow, kickoffOf, matchesFor, oddsFor, roundAt } from "@/lib/virtual";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { listVirtualBets, resultsFor, settleVirtual } from "@/server/virtual";
import { gameOff } from "@/server/gamecontrols";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Virtual Football" };
export const dynamic = "force-dynamic";

const money = (kobo: number) => formatMoney(kobo / K, "NGN", 2);

export default async function VirtualPage() {
  const user = await requireUser();
  await settleVirtual(user.id);
  const cfg = await getSettings();
  // Switched off in Admin → Games → Game controls.
  if (await gameOff("virtual")) redirect("/dashboard/games?closed=virtual");
  const real = cfg.realBetting && cfg.virtualReal;
  const now = clockNow();
  const round = roundAt(now);
  const [balance, bets, rg, played] = await Promise.all([betBalance(user.id, real ? "real" : "demo"), listVirtualBets(user.id, 15, real ? "real" : "demo"), getRg(user.id), resultsFor(round - 1, now)]);
  const prev = matchesFor(round - 1);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 flex flex-wrap items-center gap-3 text-2xl font-extrabold">
          Virtual Football {!real && <StatusBadge tone="neutral">Play money</StatusBadge>}
        </h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          A new round of 8 computer-simulated matches every 3 minutes. Pick a result, or goals over or under 2.5, and watch the round play out. Teams are made up. 18+ only.
        </p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <VirtualGame
        round={round}
        kickoff={kickoffOf(round)}
        matches={matchesFor(round).map((m) => ({ home: m.home, away: m.away, odds: oddsFor(m) }))}
        prevKickoff={kickoffOf(round - 1)}
        played={prev.map((m, i) => ({ home: m.home, away: m.away, result: played![i]! }))}
        serverNow={now}
        balance={balance}
        real={real}
        limits={betLimits(cfg)}
      />
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>My virtual bets</CardTitle>
        {bets.length === 0 ? (
          <p className="m-0 text-sm text-muted">No virtual bets yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {bets.map((b) => (
              <li key={b.id} className="flex flex-col gap-1.5 rounded-lg bg-field p-3 text-sm">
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
