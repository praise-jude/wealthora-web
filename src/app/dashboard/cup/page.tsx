import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { placeCupBetAction } from "@/app/actions/virtual";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { VirtualGame } from "@/components/dashboard/VirtualGame";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/components/ui/cn";
import { formatOdds } from "@/lib/betting";
import { cupOf, cupRoundAt, groupsFor, STAGES, tables, winnerOf } from "@/lib/cup";
import { formatDateTime, formatMoney } from "@/lib/format";
import { clockNow, kickoffOf, oddsFor, PLAY_MS } from "@/lib/virtual";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { cupStages, myCupBets, settleCup } from "@/server/cup";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { gameOff } from "@/server/gamecontrols";

export const metadata: Metadata = { title: "Virtual Nations Cup" };
export const dynamic = "force-dynamic";
const money = (kobo: number) => formatMoney(kobo / 100, "NGN", 2);

export default async function CupPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  // Switched off in Admin → Games → Game controls.
  if (await gameOff("cup")) redirect("/dashboard/games?closed=cup");
  if (!cfg.realBetting || !cfg.virtualReal) redirect("/dashboard/games");
  const now = clockNow();
  await settleCup(now);
  const r = cupRoundAt(now);
  const { t, stage } = cupOf(r);
  const prev = cupOf(r - 1);
  const [stages, prevStages, balance, rg, bets] = await Promise.all([
    cupStages(t, stage, now), prev.t === t ? Promise.resolve(null) : cupStages(prev.t, prev.stage, now), betBalance(user.id, "real"), getRg(user.id), myCupBets(user.id),
  ]);
  const current = stages[stage];
  // The stage being played: the previous round, which may belong to the previous cup.
  const playedStage = prev.t === t ? stages[prev.stage] : prevStages?.[prev.stage];
  // Tables and bracket of the cup on screen (while a new cup's first matchday takes bets, show the one just finished).
  const shownT = stage === 0 && prevStages ? prev.t : t;
  const shown = shownT === t ? stages : prevStages!;
  const finished = (s: number) => Boolean(shown[s]?.results) && now >= kickoffOf(shown[s]!.round) + PLAY_MS;
  const groupResults = shown.slice(0, 3).filter((_, s) => finished(s)).map((x) => x.results!);
  const tb = tables(shownT, groupResults);
  const limits = betLimits(cfg);

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href="/dashboard/games" prefetch={false} className="w-fit text-sm">
          ← All games
        </Link>
        <h1 className="m-0 text-2xl font-extrabold">Virtual Nations Cup</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Sixteen African nations, four groups, then quarter-finals, semi-finals and the final: a whole tournament every 18 minutes, one stage every 3 minutes. Bet on any match, and tap
          a match to watch it. Knockout bets are on the 90 minutes; penalties decide who goes through. Results are computer-simulated. 18+ only.
        </p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />

      <Card className="flex flex-wrap items-center justify-between gap-2 p-4">
        <span className="text-sm font-bold">
          Cup #{t % 10_000} · now taking bets: <span className="text-orange">{STAGES[stage]}</span>
        </span>
        <span className="flex flex-wrap gap-1.5 text-xs">
          {STAGES.map((s, i) => (
            <span key={s} className={cn("rounded-full px-2.5 py-1 font-semibold", i < stage ? "bg-success-tint text-success" : i === stage ? "bg-orange text-white" : "bg-field text-muted")}>
              {["MD1", "MD2", "MD3", "QF", "SF", "Final"][i]}
            </span>
          ))}
        </span>
      </Card>

      {current && current.matches.length > 0 ? (
        <VirtualGame
          round={r}
          kickoff={kickoffOf(r)}
          matches={current.matches.map((m) => ({ home: m.home, away: m.away, odds: oddsFor(m) }))}
          prevKickoff={kickoffOf(r - 1)}
          played={playedStage?.results ? playedStage.matches.map((m, i) => ({ home: m.home, away: m.away, result: playedStage.results![i]! })) : []}
          serverNow={now}
          balance={balance}
          real
          limits={limits}
          placeAction={placeCupBetAction}
          title={`Cup #${t % 10_000} · ${STAGES[stage]}`}
        />
      ) : (
        <Card className="p-5 text-sm text-muted">The draw for this stage is being made. Refresh in a moment.</Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Groups · Cup #{shownT % 10_000}</CardTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            {groupsFor(shownT).map((_, gi) => (
              <table key={gi} className="w-full text-xs tabular-nums">
                <thead>
                  <tr className="text-left text-muted">
                    <th className="py-1">Group {"ABCD"[gi]}</th>
                    <th className="py-1 text-right">P</th>
                    <th className="py-1 text-right">GD</th>
                    <th className="py-1 text-right">Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {tb[gi]!.map((row, k) => (
                    <tr key={row.team} className={cn("border-t border-line-soft", k < 2 && groupResults.length === 3 && "font-bold text-success")}>
                      <td className="py-1">{row.team}</td>
                      <td className="py-1 text-right">{row.p}</td>
                      <td className="py-1 text-right">{row.gf - row.ga > 0 ? "+" : ""}{row.gf - row.ga}</td>
                      <td className="py-1 text-right font-bold">{row.pts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
        </Card>
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Knockout bracket</CardTitle>
          {[3, 4, 5].map((s) => {
            const st = shown[s];
            return (
              <div key={s} className="flex flex-col gap-1.5">
                <span className="text-xs font-bold uppercase tracking-wide text-muted">{STAGES[s]}</span>
                {st && st.matches.length ? (
                  st.matches.map((m, i) => {
                    const res = finished(s) ? st.results?.[i] : undefined;
                    const w = res ? winnerOf(m, res) : null;
                    return (
                      <div key={i} className="flex items-center justify-between gap-2 rounded-md bg-field px-3 py-1.5 text-sm">
                        <span className={cn(w === m.home && "font-bold text-success")}>{m.home}</span>
                        <span className="text-xs tabular-nums text-muted">
                          {res ? `${res.home}–${res.away}${res.pens ? ` (${res.pens.home}–${res.pens.away} pens)` : ""}` : "v"}
                        </span>
                        <span className={cn(w === m.away && "font-bold text-success")}>{m.away}</span>
                      </div>
                    );
                  })
                ) : (
                  <span className="text-xs text-muted">To be decided</span>
                )}
              </div>
            );
          })}
          {finished(5) && shown[5]?.results && (
            <p className="m-0 rounded-md bg-orange-tint px-3 py-2 text-center text-sm font-extrabold">🏆 Champions: {winnerOf(shown[5]!.matches[0]!, shown[5]!.results[0]!)}</p>
          )}
        </Card>
      </div>

      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>My Nations Cup bets</CardTitle>
        {bets.length === 0 ? (
          <p className="m-0 text-sm text-muted">No Nations Cup bets yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {bets.map((b) => (
              <li key={b.ref} className="flex flex-col gap-1.5 rounded-lg bg-field p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted">
                    {b.ref} · {b.stage} · {formatDateTime(b.createdAt)} · stake {money(b.stake)} · odds {formatOdds(b.odds)}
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
