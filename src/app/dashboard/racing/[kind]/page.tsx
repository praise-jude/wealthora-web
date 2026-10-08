import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { VirtualRace } from "@/components/dashboard/VirtualRace";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatOdds } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import { clockNow } from "@/lib/virtual";
import { RACE_KINDS, RACE_SETUP, raceAt, type RaceKind } from "@/lib/vracing";
import { requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { myRaceBets, raceResult, settleRaces } from "@/server/vracing";
import { gameOff } from "@/server/gamecontrols";

export const dynamic = "force-dynamic";
const money = (kobo: number) => formatMoney(kobo / 100, "NGN", 2);

export async function generateMetadata({ params }: PageProps<"/dashboard/racing/[kind]">): Promise<Metadata> {
  const { kind } = await params;
  return { title: RACE_SETUP[kind as RaceKind]?.label ?? "Racing" };
}

export default async function RacingPage({ params }: PageProps<"/dashboard/racing/[kind]">) {
  const { kind: k } = await params;
  if (!RACE_KINDS.includes(k as RaceKind)) notFound();
  const kind = k as RaceKind;
  const setup = RACE_SETUP[kind];
  const user = await requireUser();
  const cfg = await getSettings();
  // Switched off in Admin → Games → Game controls.
  if (await gameOff(kind)) redirect(`/dashboard/games?closed=${kind}`);
  if (!cfg.realBetting || !cfg.virtualReal) redirect("/dashboard/games");
  const now = clockNow();
  await settleRaces(now);
  const race = raceAt(kind, now);
  const [balance, rg, last, bets] = await Promise.all([betBalance(user.id, "real"), getRg(user.id), raceResult(kind, race - 1, now), myRaceBets(user.id, kind)]);
  const limits = betLimits(cfg);

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href="/dashboard/games" prefetch={false} className="w-fit text-sm">
          ← All games
        </Link>
        <h1 className="m-0 text-2xl font-extrabold">{setup.label}</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          {kind === "ludo"
            ? "Red, Green, Yellow and Blue race their pieces home every 2 minutes, rolled by the site's random-number system. Back a colour to win, or to place (home first or second). 18+ only."
            : `A ${setup.runners}-${setup.noun} race every ${setup.every / 60_000} minutes. Back a ${setup.noun} to win, or to place (finish in the top ${setup.placeTop}). Runners are made up. 18+ only.`}
        </p>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <VirtualRace kind={kind} race={race} lastOrder={last} serverNow={now} balance={balance} limits={{ minStake: limits.minStake, maxStake: limits.maxStake }} />
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>My race bets</CardTitle>
        {bets.length === 0 ? (
          <p className="m-0 text-sm text-muted">No race bets yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {bets.map((b) => (
              <li key={b.ref} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-field p-3 text-sm">
                <span className="flex flex-col">
                  <span className="font-semibold">
                    {b.runner} to {b.market} · {formatOdds(b.odds)}
                  </span>
                  <span className="text-xs text-muted">
                    {b.ref} · race {b.race % 10_000} · {formatDateTime(b.createdAt)} · stake {money(b.stake)}
                    {b.finished ? ` · finished ${b.finished}${["st", "nd", "rd"][b.finished - 1] ?? "th"}` : ""}
                  </span>
                </span>
                <StatusBadge tone={b.status === "won" ? "success" : b.status === "lost" ? "danger" : "info"}>
                  {b.status === "won" ? `Won ${money(b.payout ?? 0)}` : b.status === "lost" ? "Lost" : `Pays ${money(b.potential)}`}
                </StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
