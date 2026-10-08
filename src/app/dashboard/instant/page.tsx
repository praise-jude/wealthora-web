import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { InstantVirtual } from "@/components/dashboard/InstantVirtual";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatOdds } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { boardMatches, myInstant, nextBoard } from "@/server/instant";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { gameOff } from "@/server/gamecontrols";

export const metadata: Metadata = { title: "Instant Virtuals" };
export const dynamic = "force-dynamic";
const money = (kobo: number) => formatMoney(kobo / 100, "NGN", 2);

export default async function InstantPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  // Switched off in Admin → Games → Game controls.
  if (await gameOff("instant")) redirect("/dashboard/games?closed=instant");
  if (!cfg.realBetting || !cfg.virtualReal) redirect("/dashboard/games");
  const [board, balance, rg, tickets] = await Promise.all([nextBoard(user.id), betBalance(user.id, "real"), getRg(user.id), myInstant(user.id)]);
  const limits = betLimits(cfg);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Instant Virtuals</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">No waiting: pick from your own board of 8 matches, press Play, and watch the full 90 minutes in 15 seconds. Winnings are paid at once. 18+ only.</p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <InstantVirtual
        key={board}
        board={board}
        matches={boardMatches(board).map((m) => ({ home: m.home, away: m.away, odds: m.odds }))}
        balance={balance}
        limits={{ minStake: limits.minStake, maxStake: limits.maxStake, maxPayout: limits.maxPayout }}
      />
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>My instant tickets</CardTitle>
        {tickets.length === 0 ? (
          <p className="m-0 text-sm text-muted">No instant tickets yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {tickets.map((b) => (
              <li key={b.ref} className="flex flex-col gap-1.5 rounded-lg bg-field p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted">
                    {b.ref} · {formatDateTime(b.createdAt)} · stake {money(b.stake)} · odds {formatOdds(b.odds)}
                  </span>
                  <StatusBadge tone={b.status === "won" ? "success" : "danger"}>{b.status === "won" ? `Won ${money(b.payout)}` : "Lost"}</StatusBadge>
                </div>
                {b.picks.map((p, i) => (
                  <span key={i}>
                    {p.won ? "✓" : "✗"} {p.label} <span className="text-xs text-muted">{p.score}</span>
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
