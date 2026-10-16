import type { Metadata } from "next";
import { FaFutbol } from "react-icons/fa6";
import { RgNotice } from "@/components/dashboard/RgNotice";
import { TipsStrip } from "@/components/TipsStrip";
import { listTips } from "@/server/tips";
import { listFavourites } from "@/server/favourites";
import { Sportsbook } from "@/components/dashboard/Sportsbook";
import { compactPrices } from "@/lib/compact";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatDateTime, formatDayLabel } from "@/lib/format";
import { looksFor } from "@/server/teamlook";
import { loadPlayerNames } from "@/server/playerstats";
import { requireUser } from "@/server/auth";
import { betBalance, BOOKING_RE, editableBet, hotPicks, listOpenFixtures } from "@/server/betting";
import { listFreeBets } from "@/server/promos";
import { getRg } from "@/server/rg";
import { betLimits, getSettings } from "@/server/settings";
import { getLang } from "@/server/lang";
import { memberDict } from "@/lib/i18n/member";
import { effectiveBoostTop, livePromos } from "@/server/promotions";
import { PromoStrip } from "@/components/PromoStrip";

export const metadata: Metadata = { title: "Sports" };

export default async function SportsPage({ searchParams }: PageProps<"/dashboard/sports">) {
  const [user, { code, edit, q }, cfg] = await Promise.all([requireUser(), searchParams, getSettings()]);
  const real = cfg.realBetting;
  // One round for everything that doesn't depend on the match list, then one for what does.
  const [fixtures, balance, freeBets, rg, tips, favourites, hot, boostTop, promos, editing, lang] = await Promise.all([
    listOpenFixtures(), betBalance(user.id, real ? "real" : "demo"), listFreeBets(user.id), getRg(user.id), listTips(3), listFavourites(user.id),
    real ? hotPicks(10).catch(() => []) : Promise.resolve([]),
    effectiveBoostTop(cfg.accaBoostTop), real ? livePromos().catch(() => []) : Promise.resolve([]),
    // Edit Bet: the member's own open bet, loaded into the slip.
    typeof edit === "string" && /^[a-zA-Z0-9]{1,40}$/.test(edit) ? editableBet(user.id, edit) : Promise.resolve(null),
    getLang(),
  ]);
  const [looks, players] = await Promise.all([
    looksFor(fixtures),
    loadPlayerNames(fixtures.flatMap((f) => Object.keys(f.prices).filter((k) => k.startsWith("gs:") || k.startsWith("bk:")).map((k) => k.slice(3)))).catch(() => ({}) as Record<string, string>),
  ]);
  const m = memberDict(lang);
  const initialCode = typeof code === "string" && BOOKING_RE.test(code.toUpperCase()) ? code.toUpperCase() : undefined;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 text-2xl font-extrabold">{m.sports.title}</h1>
          <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">{m.sports.intro}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/dashboard/leaderboard" size="sm" variant="outline" shape="lg">
            {m.sports.leaderboard}
          </ButtonLink>
          <ButtonLink href="/dashboard/bets" size="sm" variant="outline" shape="lg">
            {m.sports.myBets}
          </ButtonLink>
        </div>
      </div>
      <RgNotice until={rg.excludeUntil} kind={rg.excludeKind} />
      <PromoStrip promos={promos} />
      {!initialCode && !editing && <TipsStrip tips={tips} signedIn />}
      {fixtures.length === 0 ? (
        <EmptyState icon={<FaFutbol />} title={m.sports.noneTitle} body={m.sports.noneBody} />
      ) : (
        <Sportsbook
          balance={balance}
          players={players}
          t={{ ...m.slip, ...m.bet }}
          boostTop={boostTop}
          hot={hot}
          real={real}
          limits={betLimits(cfg)}
          boost={cfg.accaBoost}
          favourites={favourites}
          initialQuery={typeof q === "string" ? q.slice(0, 60) : undefined}
          edit={editing ? { betId: editing.id, ref: editing.ref, stake: editing.stake, picks: editing.picks } : undefined}
          insurance={cfg.accaInsurance ? { minLegs: cfg.insuranceMinLegs, cap: cfg.insuranceCap * 100 } : null}
          initialCode={initialCode}
          freeBets={freeBets.filter((b) => b.status === "available").map((b) => ({ id: b.id, amount: b.amount, minOdds: b.minOdds, expires: formatDayLabel(b.expiresAt) }))}
          fixtures={fixtures.map((f) => ({
            id: f.id, sport: f.sport, league: f.league, home: f.home, away: f.away, kickoff: formatDateTime(f.startsAt), startsAt: f.startsAt, look: looks.get(f.id), live: f.live,
            score: f.live && f.liveHome !== null && f.liveAway !== null ? `${f.liveHome}–${f.liveAway}${f.liveNote ? ` · ${f.liveNote}` : ""}` : null,
            ...compactPrices(f.prices),
            stream: Boolean(f.stream),
          }))}
        />
      )}
    </>
  );
}
