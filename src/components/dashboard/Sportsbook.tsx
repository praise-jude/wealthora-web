"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FaBolt, FaGift, FaXmark } from "react-icons/fa6";
import { createBookingAction, loadBookingAction, placeBetAction, type BetState } from "@/app/actions/bets";
import { createGroupAction } from "@/app/actions/together";
import { FavStar } from "@/components/dashboard/SocialButtons";
import { mainMarket, MatchHeader, SportRail } from "@/components/dashboard/SportRail";
import { Flag, TeamMark, type TeamLook } from "@/components/TeamMark";
import { cn } from "@/components/ui/cn";
import { BOOST_MIN_ODDS, BOOST_TABLE, BOOST_TOP_PCT, boostBps, combinedOdds, FLEX_RULES, insuranceFee, SYSTEM_MAX_LEGS, SYSTEM_MIN_LEGS, systemLines, featuredMarkets, formatOdds, isPlayerMarket, selectionId, K, marketLabel, marketsIn, MAX_LEGS, outcomesOf, pickLabel, playerName, potentialFor, rememberPlayers, type BetLimits } from "@/lib/betting";
import { formatMoney } from "@/lib/format";
import { fill, memberDict, type MDict } from "@/lib/i18n/member";

export type SportsFixture = {
  id: string; sport: string; league: string; home: string; away: string; kickoff: string;
  /** Start time (ISO), for the countdown. */
  startsAt?: string;
  /** League flag and each side's flag or jersey. */
  look?: { league: string | null; home: TeamLook; away: TeamLook };
  /** The match is being played and live betting is on. */
  live: boolean;
  /** "1–0 · 63'" while live, when the score has been entered. */
  score: string | null;
  prices: Record<string, { id: string; odds: number; status: string }>;
  /** The match has live video on its match page. */
  stream?: boolean;
};
/**
 * What the server sends: each price as just its odds ("market:outcome" → odds x100), plus the keys that are suspended. Ids and
 * statuses are rebuilt here (a selection's id is always selectionId(fixture, market, outcome)), which keeps the page small.
 */
export type CompactFixture = Omit<SportsFixture, "prices"> & { odds: Record<string, number>; off?: string[] };
function expand(f: CompactFixture): SportsFixture {
  const off = new Set(f.off ?? []);
  const { odds, off: _off, ...rest } = f;
  void _off;
  return {
    ...rest,
    prices: Object.fromEntries(Object.entries(odds).map(([k, v]) => {
      const [market = "", outcome = ""] = k.split(":");
      return [k, { id: selectionId(f.id, market, outcome), odds: v, status: off.has(k) ? "suspended" : "open" }];
    })),
  };
}
export type SlipFreeBet = { id: string; amount: number; minOdds: number; expires: string };
/** A pick many members are backing right now ("Hot right now"). key = "market:outcome". */
export type HotPick = { fixtureId: string; key: string; label: string; match: string; bets: number };

const QUICK = [200, 500, 1000, 2000];
/** Markets shown on each match before "More markets". */
const MAIN_MARKETS = 3;
const money = (kobo: number) => formatMoney(kobo / K, "NGN", 2);
/** The slip's text in the member's language (English when not given, e.g. on the agent counter). */
export type SlipText = MDict["slip"] & MDict["bet"];
const EN: SlipText = { ...memberDict("en").slip, ...memberDict("en").bet };
const small = "h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink hover:border-orange hover:text-orange disabled:opacity-60";

/**
 * Fixtures with odds buttons and a bet slip. The slip only remembers WHICH outcome was picked per match; the odds shown
 * always come from the latest data, so after an odds change the slip shows (and sends) the new price. The server decides.
 */
export function Sportsbook({
  fixtures: sent, balance, real, limits, boost, freeBets, initialCode, forCustomer, edit, insurance, favourites, initialQuery, t = EN, boostTop = BOOST_TOP_PCT, hot = [], players,
}: {
  /** Names of the players in goalscorer / booking markets (id → name). */
  players?: Record<string, string>;
  fixtures: CompactFixture[];
  t?: SlipText;
  /** The acca boost at 20 picks, in % (Admin → Settings); the whole boost table scales with it. */
  boostTop?: number;
  hot?: HotPick[];
  /** Search text to start with (from a "Bet on this match" link). */
  initialQuery?: string;
  /** The member's starred teams and leagues (search and "Favourites only" use them). */
  favourites?: { teams: string[]; leagues: string[] };
  balance: number; real: boolean; limits: BetLimits; boost: boolean; freeBets: SlipFreeBet[]; initialCode?: string;
  /** Edit Bet: one of the member's open bets loaded into the slip; placing it replaces that bet. */
  edit?: { betId: string; ref: string; stake: number; picks: Record<string, string> };
  /** Acca insurance rules, when switched on (cap in kobo). */
  insurance?: { minLegs: number; cap: number } | null;
  /** Agent counter: the slip asks whose account the bet goes into. The stake comes from the agent's balance. */
  forCustomer?: boolean;
}) {
  const router = useRouter();
  if (players) rememberPlayers(players);
  const fixtures = useMemo(() => sent.map(expand), [sent]);
  const [picked, setPicked] = useState<Record<string, string>>(edit?.picks ?? {});
  const [stake, setStake] = useState(edit ? String(edit.stake / K) : "500");
  const [editing, setEditing] = useState(edit ?? null);
  const [customer, setCustomer] = useState("");
  const [freeBetId, setFreeBetId] = useState("");
  const [result, setResult] = useState<BetState>(undefined);
  const [pending, start] = useTransition();
  const [code, setCode] = useState(initialCode ?? "");
  const [booking, setBooking] = useState<{ error?: string; note?: string; made?: string } | null>(null);
  const [bookingBusy, setBookingBusy] = useState(false);
  const loadedInitial = useRef(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState(initialQuery ?? "");
  const [favOnly, setFavOnly] = useState(false);
  /** Sport chosen in the rail ("" every sport, "live" only matches being played). */
  const [sport, setSport] = useState("");
  /** Which of the featured matches the header shows. */
  const [focus, setFocus] = useState(0);
  /** Market search text, per match with all markets open. */
  const [marketQ, setMarketQ] = useState<Record<string, string>>({});
  /** Bet type: "acca" (normal), "cut1".."cut3" (Flexi Cut) or "sys2".."sys7" (system bet, combinations of that many picks). */
  const [betType, setBetType] = useState("acca");
  /** The booking code the slip was loaded from (a tipster's code earns them a share if the bet wins). */
  const [fromCode, setFromCode] = useState("");
  /** The member chose to buy insurance on this accumulator. */
  const [insure, setInsure] = useState(false);
  /** Group ticket form: open, and its fields. */
  const [group, setGroup] = useState<{ open: boolean; title: string; target: string; share: string; error?: string; busy?: boolean }>({ open: false, title: "", target: "5000", share: "1000" });
  const favTeams = new Set(favourites?.teams ?? []);
  const favLeagues = new Set(favourites?.leagues ?? []);
  const q = query.trim().toLowerCase();
  const shownFixtures = fixtures.filter(
    (f) =>
      (!sport || (sport === "live" ? f.live : f.sport === sport)) &&
      (!q || `${f.home} ${f.away} ${f.league} ${f.sport}`.toLowerCase().includes(q)) &&
      (!favOnly || favTeams.has(f.home) || favTeams.has(f.away) || favLeagues.has(f.league) || Boolean(picked[f.id])),
  );

  const anyLive = fixtures.some((f) => f.live);
  // Live odds move during a match: keep the page fresh while a live match is listed and the tab is in view.
  useEffect(() => {
    if (!anyLive) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 15_000);
    return () => clearInterval(t);
  }, [anyLive, router]);

  const legs = useMemo(
    () =>
      fixtures.flatMap((f) => {
        const key = picked[f.id];
        const price = key ? f.prices[key] : undefined;
        if (!key || !price || price.status !== "open") return [];
        const [market, outcome] = key.split(":") as [string, string];
        return [{ fixtureId: f.id, selectionId: price.id, odds: price.odds, live: f.live, match: `${f.home} v ${f.away}`, label: pickLabel(market, outcome, f.home, f.away, f.sport) }];
      }),
    [fixtures, picked],
  );

  const freeBet = freeBets.find((b) => b.id === freeBetId) ?? null;
  const stakeNum = Number(stake.replace(/,/g, ""));
  const stakeKobo = freeBet ? freeBet.amount : Number.isFinite(stakeNum) ? Math.round(stakeNum * K) : 0;
  const stakeOk = freeBet ? true : stakeKobo >= limits.minStake && stakeKobo <= limits.maxStake && stakeKobo <= balance;
  const odds = legs.map((l) => l.odds);
  const total = combinedOdds(odds);
  // Flexi Cut and system bets: pre-match, own money, not from the agent counter or while editing. An option that no longer fits the slip falls back to a normal bet.
  const typesOk = !freeBet && !forCustomer && !editing && legs.length >= 3 && !legs.some((l) => l.live);
  const cutOptions = typesOk ? FLEX_RULES.filter((r) => legs.length >= r.minLegs).map((r) => r.cut) : [];
  const sysOptions = typesOk && legs.length >= SYSTEM_MIN_LEGS && legs.length <= SYSTEM_MAX_LEGS ? Array.from({ length: legs.length - 2 }, (_, i) => i + 2) : [];
  const wantCut = betType.startsWith("cut") ? Number(betType.slice(3)) : 0;
  const wantSys = betType.startsWith("sys") ? Number(betType.slice(3)) : 0;
  const cut = cutOptions.includes(wantCut) ? wantCut : 0;
  const sysK = sysOptions.includes(wantSys) ? wantSys : 0;
  const lines = sysK ? systemLines(legs.length, sysK) : 0;
  const bps = boost && !freeBet && !cut && !sysK ? boostBps(odds, boostTop) : 0;
  const potential = legs.length && stakeKobo > 0 ? potentialFor(stakeKobo, odds, { free: Boolean(freeBet), boosted: bps > 0, boostTop, cut, system: sysK }) : 0;
  const tooBig = potential > limits.maxPayout;
  const freeOddsShort = Boolean(freeBet) && legs.length > 0 && total < freeBet!.minOdds;
  const qualifying = odds.filter((o) => o >= BOOST_MIN_ODDS).length;
  const nextStep = boost && !freeBet && !cut && !sysK ? BOOST_TABLE.find(([n]) => n > qualifying) : undefined;
  const nextBoost = nextStep && boostTop > 0 ? ([nextStep[0], Math.floor((nextStep[1] * boostTop) / BOOST_TOP_PCT)] as const) : undefined;
  // Insurance the member can buy: plain accumulators of 3+ picks with their own money, when no promotion already insures them.
  const promoInsured = insurance && !freeBet && !forCustomer && !cut && !sysK && legs.length >= insurance.minLegs && odds.every((o) => o >= 120);
  const fee = real && !promoInsured && !freeBet && !forCustomer && !editing && !cut && !sysK && stakeKobo > 0 ? insuranceFee(stakeKobo, odds) : null;
  const buying = insure && fee !== null;
  const insuredFor = buying ? stakeKobo : insurance && !freeBet && !forCustomer && !cut && !sysK && legs.length >= insurance.minLegs && odds.every((o) => o >= 120) ? Math.min(stakeKobo, insurance.cap) : 0;

  function toggle(fixtureId: string, key: string) {
    setResult(undefined);
    setBooking(null);
    setPicked((p) => {
      const next = { ...p };
      if (next[fixtureId] === key) delete next[fixtureId];
      else next[fixtureId] = key;
      return next;
    });
  }

  function submit() {
    const form = new FormData();
    form.set("picks", JSON.stringify(legs.map((l) => ({ selectionId: l.selectionId, odds: l.odds }))));
    form.set("stake", stake);
    if (freeBet) form.set("freeBet", freeBet.id);
    if (forCustomer) form.set("customer", customer);
    if (editing) form.set("edit", editing.betId);
    if (cut) form.set("cut", String(cut));
    if (sysK) form.set("system", String(sysK));
    if (buying) form.set("insure", "1");
    if (fromCode) form.set("from", fromCode);
    start(async () => {
      const r = await placeBetAction(undefined, form);
      setResult(r);
      if (r?.success) {
        setPicked({});
        setFreeBetId("");
        setBooking(null);
        setEditing(null);
        setInsure(false);
        setFromCode("");
      }
      router.refresh();
    });
  }

  async function loadCode(value: string) {
    const c = value.trim().toUpperCase();
    if (!c) return;
    setBookingBusy(true);
    const r = await loadBookingAction(c);
    setBookingBusy(false);
    if (r?.picks) {
      setPicked(r.picks);
      setFromCode(c);
      setResult(undefined);
      setBooking({ note: r.dropped ? fill(t.loadedDropped, { n: r.dropped }) : t.loaded });
    } else setBooking({ error: r?.error ?? t.notFound });
  }

  // A link like /dashboard/sports?code=ABC234 fills the slip once, when the page opens.
  useEffect(() => {
    if (loadedInitial.current || !initialCode) return;
    loadedInitial.current = true;
    void loadCode(initialCode);
  }, [initialCode]);

  async function makeCode() {
    setBookingBusy(true);
    const r = await createBookingAction(legs.map((l) => l.selectionId));
    setBookingBusy(false);
    setBooking(r?.code ? { made: r.code } : { error: r?.error ?? "Couldn't make a booking code. Try again." });
  }

  const leagues = [...new Set(shownFixtures.map((f) => `${f.sport} · ${f.league}`))];
  // The header steps through the next few matches with a winner market (live ones first, as the list is ordered).
  const featured = shownFixtures.filter((f) => mainMarket(f)).slice(0, 10);
  const head = featured.length ? featured[((focus % featured.length) + featured.length) % featured.length]! : null;
  const shareLink = booking?.made && typeof window !== "undefined" ? `${window.location.origin}/dashboard/sports?code=${booking.made}` : "";

  return (
    <div className="sb-blue -mx-4 grid items-start gap-4 bg-page px-3 py-4 sm:mx-0 sm:rounded-xl sm:p-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-4">
        {favourites && (
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.search}
              aria-label={t.search}
              className="h-10 min-w-0 flex-1 basis-56 rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none"
            />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={favOnly} onChange={(e) => setFavOnly(e.target.checked)} className="size-4 accent-orange" />
              {t.favOnly}
            </label>
          </div>
        )}
        <SportRail
          fixtures={fixtures}
          value={sport}
          onChange={(v) => {
            setSport(v);
            setFocus(0);
          }}
        />
        {head && (
          <MatchHeader
            fixture={head}
            picked={picked[head.id]}
            onPick={(key) => toggle(head.id, key)}
            onPrev={() => setFocus((i) => i - 1)}
            onNext={() => setFocus((i) => i + 1)}
            position={`${featured.indexOf(head) + 1}/${featured.length}`}
            linkStats={!forCustomer}
          />
        )}
        {hot.some((h) => fixtures.some((f) => f.id === h.fixtureId && f.prices[h.key]?.status === "open")) && (
          <section aria-label="Hot right now" className="flex flex-col gap-2">
            <span className="text-[13px] font-bold uppercase tracking-wide text-muted">🔥 Hot right now</span>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {hot.map((h) => {
                const price = fixtures.find((f) => f.id === h.fixtureId)?.prices[h.key];
                if (!price || price.status !== "open") return null;
                const on = picked[h.fixtureId] === h.key;
                return (
                  <button
                    key={`${h.fixtureId}${h.key}`}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(h.fixtureId, h.key)}
                    className={cn("flex min-w-[190px] flex-none flex-col gap-0.5 rounded-lg border px-3 py-2 text-left text-xs", on ? "border-orange bg-orange text-white" : "border-line bg-card hover:border-orange")}
                  >
                    <span className="truncate font-bold">{h.label}</span>
                    <span className={cn("truncate", on ? "text-white/85" : "text-muted")}>{h.match}</span>
                    <span className="flex justify-between gap-2">
                      <span className={on ? "text-white/85" : "text-muted"}>{h.bets} bets</span>
                      <strong className="tabular-nums">{formatOdds(price.odds)}</strong>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
        {leagues.length === 0 && <p className="m-0 rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-muted">{t.noMatches} {favOnly ? t.starHint : t.tryAnother}</p>}
        {leagues.map((league) => (
          <section key={league} aria-label={league} className="overflow-hidden rounded-lg border border-line bg-card">
            <h2 className="m-0 flex items-center justify-between gap-2 border-b border-line bg-field px-4 py-2.5 text-[13px] font-bold uppercase tracking-wide text-muted">
              <span className="flex min-w-0 items-center gap-2">
                {(() => {
                  const code = shownFixtures.find((f) => `${f.sport} · ${f.league}` === league)?.look?.league;
                  return code ? <Flag code={code} height={12} /> : null;
                })()}
                <span className="truncate">{league}</span>
              </span>
              {favourites && <FavStar kind="league" name={league.split(" · ").slice(1).join(" · ")} on={favLeagues.has(league.split(" · ").slice(1).join(" · "))} />}
            </h2>
            <ul className="m-0 list-none p-0">
              {shownFixtures
                .filter((f) => `${f.sport} · ${f.league}` === league)
                .map((f) => (
                  <li key={f.id} className="flex flex-col gap-3 border-t border-line-soft p-4 first:border-t-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <span className="flex flex-wrap items-center gap-1 text-[15px] font-bold">
                        <TeamMark look={f.look?.home} size={22} className="mr-0.5" />
                        {f.home}
                        {favourites && <FavStar kind="team" name={f.home} on={favTeams.has(f.home)} />}
                        <span className="font-normal text-muted">v</span>
                        <TeamMark look={f.look?.away} size={22} className="mx-0.5" />
                        {f.away}
                        {favourites && <FavStar kind="team" name={f.away} on={favTeams.has(f.away)} />}
                      </span>
                      {f.live ? (
                        <span className="flex items-center gap-2 text-xs font-bold text-danger">
                          <span className="inline-flex items-center gap-1 rounded-full bg-danger-tint px-2 py-0.5">
                            <span className="size-1.5 rounded-full bg-danger" aria-hidden />
                            LIVE
                          </span>
                          {f.score && <span className="tabular-nums text-ink">{f.score}</span>}
                          {f.stream && !forCustomer && (
                            <Link href={`/dashboard/match/${f.id}#watch`} prefetch={false} className="rounded-full bg-danger px-2 py-0.5 font-bold text-white no-underline">
                              ▶ Watch
                            </Link>
                          )}
                        </span>
                      ) : (
                        <span className="flex items-center gap-2 text-xs text-muted">
                          {f.kickoff}
                          {f.stream && !forCustomer && (
                            <Link href={`/dashboard/match/${f.id}#watch`} prefetch={false} className="font-bold text-danger">
                              ▶ Live video
                            </Link>
                          )}
                          {!forCustomer && (
                            <Link href={`/dashboard/match/${f.id}`} prefetch={false} className="font-semibold">
                              Stats
                            </Link>
                          )}
                          {!forCustomer && f.sport === "Football" && (
                            <Link href={`/dashboard/match/${f.id}#builder`} prefetch={false} className="rounded-full bg-orange-tint px-2 py-0.5 font-bold text-orange">
                              Bet Builder
                            </Link>
                          )}
                        </span>
                      )}
                    </div>
                    {(() => {
                      const markets = marketsIn(Object.keys(f.prices));
                      const open = expanded.has(f.id);
                      // A pick in a hidden market keeps its market on show, so the slip never points at something out of sight.
                      const pickedMarket = picked[f.id]?.split(":")[0];
                      const top = featuredMarkets(markets, MAIN_MARKETS);
                      const mq = (marketQ[f.id] ?? "").trim().toLowerCase();
                      const shown = open ? markets.filter((m) => !mq || marketLabel(m, f.sport).toLowerCase().includes(mq) || m === pickedMarket) : markets.filter((m) => top.has(m) || m === pickedMarket);
                      return (
                        <>
                          {open && markets.length > 6 && (
                            <input
                              type="search"
                              value={marketQ[f.id] ?? ""}
                              onChange={(e) => setMarketQ((s) => ({ ...s, [f.id]: e.target.value }))}
                              placeholder={`Search ${markets.length} markets, e.g. corners, goals, handicap`}
                              aria-label={`Search markets, ${f.home} v ${f.away}`}
                              className="h-9 w-full rounded-md border border-line bg-field px-3 text-xs text-ink placeholder:text-muted focus:border-orange focus:outline-none"
                            />
                          )}
                          {open && mq && shown.length === 0 && <span className="text-xs text-muted">No market matches &quot;{marketQ[f.id]}&quot;.</span>}
                          <div className="flex flex-wrap gap-x-6 gap-y-3">
                            {shown.map((m) => {
                              const outcomes = isPlayerMarket(m)
                                ? Object.keys(f.prices).filter((k) => k.startsWith(`${m}:`)).map((k) => ({ key: k.slice(m.length + 1), label: playerName(k.slice(m.length + 1)).split(" ").slice(-1)[0]! })).sort((a, b) => f.prices[`${m}:${a.key}`]!.odds - f.prices[`${m}:${b.key}`]!.odds)
                                : outcomesOf(m, f.sport).filter((o) => f.prices[`${m}:${o.key}`]);
                              return (
                                <div key={m} role="group" aria-label={`${marketLabel(m, f.sport)}, ${f.home} v ${f.away}`} className="flex flex-col gap-1.5">
                                  <span className="text-[11px] font-semibold text-muted">{marketLabel(m, f.sport)}</span>
                                  <div className={cn("flex gap-1.5", outcomes.length > 4 && "max-w-[min(100%,560px)] flex-wrap")}>
                                    {outcomes.map((o) => {
                                      const key = `${m}:${o.key}`;
                                      const price = f.prices[key]!;
                                      const on = picked[f.id] === key;
                                      return (
                                        <button
                                          key={o.key}
                                          type="button"
                                          aria-pressed={on}
                                          aria-label={`${pickLabel(m, o.key, f.home, f.away, f.sport)} at ${formatOdds(price.odds)}`}
                                          disabled={price.status !== "open"}
                                          onClick={() => toggle(f.id, key)}
                                          className={cn(
                                            "flex h-11 min-w-16 flex-col items-center justify-center rounded-md border px-2 text-xs leading-tight disabled:opacity-40",
                                            on ? "border-orange bg-orange text-white" : "border-line bg-field text-ink hover:border-orange",
                                          )}
                                        >
                                          <span className={on ? "text-white/85" : "text-muted"}>{o.label}</span>
                                          <span className="text-sm font-bold tabular-nums">{formatOdds(price.odds)}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          {markets.length > MAIN_MARKETS && (
                            <button
                              type="button"
                              aria-expanded={open}
                              onClick={() =>
                                setExpanded((s) => {
                                  const next = new Set(s);
                                  if (open) next.delete(f.id);
                                  else next.add(f.id);
                                  return next;
                                })
                              }
                              className="w-fit text-xs font-semibold text-orange hover:underline"
                            >
                              {open ? t.fewer : fill(t.more, { n: markets.length - shown.length })}
                            </button>
                          )}
                        </>
                      );
                    })()}
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>

      {legs.length > 0 && (
        // Phones and tablets: the slip sits below the matches, so a bar above the bottom menu jumps to it.
        <a
          href="#betslip"
          className="fixed bottom-[calc(68px+env(safe-area-inset-bottom))] left-3 right-[76px] z-20 flex items-center justify-between gap-3 rounded-xl bg-orange px-4 py-3 text-sm font-bold text-white shadow-float hover:text-white lg:hidden"
        >
          <span>
            {t.title} · {legs.length}
          </span>
          <span className="tabular-nums">{formatOdds(total)}</span>
        </a>
      )}
      <aside id="betslip" aria-label={t.title} className="flex scroll-mt-4 flex-col gap-4 rounded-lg border border-line bg-card p-5 lg:sticky lg:top-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="m-0 text-base font-bold">{t.title}</h2>
          <span className="text-xs text-muted">{legs.length === 0 ? t.empty : legs.length === 1 ? t.single : fill(t.acca, { n: legs.length })}</span>
        </div>

        {editing && (
          <p className="m-0 flex flex-wrap items-center justify-between gap-2 rounded-md border border-orange/40 bg-orange-tint px-3 py-2 text-xs text-ink">
            <span>
              {fill(t.editing, { ref: editing.ref })}
            </span>
            <button
              type="button"
              className="font-semibold text-orange underline"
              onClick={() => {
                setEditing(null);
                setPicked({});
              }}
            >
              {t.stopEditing}
            </button>
          </p>
        )}
        {result?.error && (
          <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
            {result.error}
          </p>
        )}
        {result?.success && (
          <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
            {result.success}
            {result.ref && (
              <a href={forCustomer ? `/agent/ticket/${result.ref}` : `/dashboard/receipt/${result.ref}`} className="mt-1 block font-bold text-success underline">
                {forCustomer ? "Print ticket" : t.print}
              </a>
            )}
          </p>
        )}

        {legs.length === 0 ? (
          <p className="m-0 text-sm leading-relaxed text-muted">{t.tapHint}</p>
        ) : (
          <>
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {legs.map((l) => (
                <li key={l.fixtureId} className="flex items-start gap-3 rounded-md bg-field p-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-semibold">{l.label}</span>
                    <span className="truncate text-xs text-muted">
                      {l.match}
                      {l.live && <span className="ml-1.5 font-bold text-danger">LIVE</span>}
                    </span>
                  </div>
                  <span className="text-sm font-bold tabular-nums">{formatOdds(l.odds)}</span>
                  <button type="button" aria-label={`Remove ${l.label}`} onClick={() => toggle(l.fixtureId, picked[l.fixtureId]!)} className="grid size-6 place-items-center rounded text-muted hover:text-danger">
                    <FaXmark aria-hidden />
                  </button>
                </li>
              ))}
            </ul>

            {(cutOptions.length > 0 || sysOptions.length > 0) && (
              <div className="flex flex-col gap-1.5" role="group" aria-label="Bet type">
                <span className="text-xs font-semibold">Bet type</span>
                <div className="flex flex-wrap gap-1.5">
                  {[["acca", legs.length > 1 ? "Accumulator" : "Single"], ...cutOptions.map((c) => [`cut${c}`, `Flexi Cut ${c}`]), ...sysOptions.map((k) => [`sys${k}`, `System ${k}/${legs.length}`])].map(([key, label]) => {
                    const on = key === "acca" ? !cut && !sysK : key === `cut${cut}` || key === `sys${sysK}`;
                    return (
                      <button key={key} type="button" aria-pressed={on} onClick={() => setBetType(key!)} className={cn(small, on && "border-orange bg-orange text-white hover:text-white")}>
                        {label}
                      </button>
                    );
                  })}
                </div>
                {cut > 0 && <span className="text-xs leading-relaxed text-muted">Flexi Cut {cut}: you still win if up to {cut} pick{cut === 1 ? "" : "s"} lose{cut === 1 ? "s" : ""}. The payout is lower than a full accumulator and is the same however many of them lose.</span>}
                {sysK > 0 && <span className="text-xs leading-relaxed text-muted">System {sysK}/{legs.length}: {lines} accumulators of {sysK} picks each, {stakeKobo > 0 ? `${money(Math.floor(stakeKobo / lines))} a line` : "your stake split evenly"}. Every line that comes in pays, so you can win with some picks losing.</span>}
              </div>
            )}

            {forCustomer && (
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                Customer&apos;s phone number or email <span className="font-normal text-muted">(optional)</span>
                <input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Leave empty for a cash ticket" autoComplete="off" className="h-11 w-full rounded-lg border border-line bg-field px-3 text-sm font-normal text-ink placeholder:text-muted focus:border-orange focus:outline-none" />
                <span className="text-xs font-normal text-muted">
                  {customer.trim()
                    ? "The bet goes into their account and any winnings into their wallet. The stake comes out of your balance, so collect it from them in cash first."
                    : "Cash ticket: the bet is kept under your account. Print the ticket for the customer; if it wins, you pay them cash when they bring it back. Collect the stake in cash first."}
                </span>
              </label>
            )}

            {freeBets.length > 0 && (
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                <span className="flex items-center gap-1.5">
                  <FaGift className="text-success" aria-hidden /> {t.payWith}
                </span>
                <select value={freeBetId} onChange={(e) => setFreeBetId(e.target.value)} className="h-11 w-full rounded-lg border border-line bg-field px-3 text-sm font-normal text-ink focus:border-orange focus:outline-none">
                  <option value="">{real ? t.myWallet : "My demo balance"}</option>
                  {freeBets.map((b) => (
                    <option key={b.id} value={b.id}>
                      {fill(t.freeOption, { amount: money(b.amount), odds: formatOdds(b.minOdds), date: b.expires })}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {freeBet ? (
              <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-xs leading-relaxed text-success">
                {fill(t.freeNote, { amount: money(freeBet.amount), odds: formatOdds(freeBet.minOdds) })}
              </p>
            ) : (
              <>
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  {real ? t.stake : "Stake (demo ₦)"}
                  <input inputMode="decimal" value={stake} onChange={(e) => setStake(e.target.value)} className="h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK.filter((q) => q * K >= limits.minStake && q * K <= limits.maxStake).map((q) => (
                    <button key={q} type="button" onClick={() => setStake(String(q))} className={small}>
                      {formatMoney(q)}
                    </button>
                  ))}
                </div>
              </>
            )}

            <dl className="m-0 flex flex-col gap-2 border-t border-line pt-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t.totalOdds}</dt>
                <dd className="m-0 font-bold tabular-nums">{formatOdds(total)}</dd>
              </div>
              {bps > 0 && (
                <div className="flex justify-between gap-3 text-success">
                  <dt className="flex items-center gap-1.5 font-semibold">
                    <FaBolt aria-hidden /> {t.boost}
                  </dt>
                  <dd className="m-0 font-bold tabular-nums">+{bps / 100}% winnings</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{freeBet ? t.winningsIf : t.paysIf}</dt>
                <dd className="m-0 font-extrabold tabular-nums">{potential ? money(potential) : "—"}</dd>
              </div>
            </dl>

            {fee !== null && (
              <label className="flex items-start gap-2 rounded-md border border-line px-3 py-2 text-xs leading-relaxed">
                <input type="checkbox" checked={insure} onChange={(e) => setInsure(e.target.checked)} className="mt-0.5 size-4 accent-orange" />
                <span>
                  <strong>Insure this bet for {money(fee)}</strong>: if only one pick loses, you get your {money(stakeKobo)} stake back in cash. Paid on top of the stake.
                </span>
              </label>
            )}
            {insuredFor > 0 && !buying && (
              <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-xs leading-relaxed text-success">
                {fill(t.insurance, { amount: money(insuredFor) })}
              </p>
            )}
            {nextBoost && legs.length >= 3 && (
              <p className="m-0 text-xs leading-relaxed text-muted">
                {nextBoost[0] - qualifying} more pick{nextBoost[0] - qualifying === 1 ? "" : "s"} at odds of {formatOdds(BOOST_MIN_ODDS)} or more gets a {nextBoost[1] / 100}% boost on your winnings.
              </p>
            )}
            {legs.some((l) => l.live) && <p className="m-0 text-xs leading-relaxed text-muted">{t.live}</p>}
            {legs.length > MAX_LEGS && <p className="m-0 text-xs text-danger">A bet can have at most {MAX_LEGS} picks.</p>}
            {tooBig && <p className="m-0 text-xs text-danger">{fill(t.tooBig, { amount: formatMoney(limits.maxPayout / K) })} {freeBet ? t.removePick : t.lowerOrRemove}</p>}
            {freeOddsShort && <p className="m-0 text-xs text-danger">{fill(t.freeShort, { odds: formatOdds(freeBet!.minOdds) })}</p>}
            {!stakeOk && stakeKobo > balance && <p className="m-0 text-xs text-danger">{real ? t.overBalance : "That is more than your demo balance."}</p>}
            {!stakeOk && stakeKobo <= balance && (
              <p className="m-0 text-xs text-muted">
                {fill(t.range, { min: formatMoney(limits.minStake / K), max: formatMoney(limits.maxStake / K) })}
              </p>
            )}

            {buying && <span className="text-xs text-muted">Total to pay: {money(stakeKobo + fee!)} (stake + insurance)</span>}
            <button type="button" disabled={pending || !stakeOk || (buying && stakeKobo + fee! > balance) || tooBig || freeOddsShort || legs.length > MAX_LEGS || (forCustomer && customer.trim().length > 0 && customer.trim().length < 5)} onClick={submit} className="h-11 rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
              {pending ? t.placing : editing ? t.save : freeBet ? t.placeFree : forCustomer ? (customer.trim() ? "Place bet for customer" : "Place cash ticket") : t.place}
            </button>
            {/* The answer also shows here, next to the button: the message at the top of the slip can be scrolled out of view. */}
            {result?.error && (
              <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
                {result.error}
              </p>
            )}
            {result?.success && (
              <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
                {result.success}
                {result.ref && (
                  <a href={forCustomer ? `/agent/ticket/${result.ref}` : `/dashboard/receipt/${result.ref}`} className="mt-1 block font-bold text-success underline">
                    {forCustomer ? "Print ticket" : t.print}
                  </a>
                )}
              </p>
            )}
          </>
        )}

        <div className="flex flex-col gap-2.5 border-t border-line pt-3">
          <span className="text-xs font-semibold">{t.bookingCode}</span>
          {booking?.error && (
            <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-xs text-danger">
              {booking.error}
            </p>
          )}
          {booking?.note && (
            <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-xs text-success">
              {booking.note}
            </p>
          )}
          {booking?.made ? (
            <div className="flex flex-col gap-2 rounded-md bg-field p-3">
              <span className="text-xs text-muted">{t.shareCode}</span>
              <span className="font-mono text-xl font-extrabold tracking-[0.2em]">{booking.made}</span>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={small} onClick={() => navigator.clipboard?.writeText(booking.made!)}>
                  {t.copyCode}
                </button>
                <button type="button" className={small} onClick={() => navigator.clipboard?.writeText(shareLink)}>
                  {t.copyLink}
                </button>
                <a className={cn(small, "inline-flex items-center")} href={`https://wa.me/?text=${encodeURIComponent(`My Wealthora Bet picks. Booking code ${booking.made}: ${shareLink}`)}`} target="_blank" rel="noopener noreferrer">
                  WhatsApp
                </a>
              </div>
              <span className="text-[11px] leading-relaxed text-muted">{t.codeNote}</span>
            </div>
          ) : (
            <>
              <form
                className="flex gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadCode(code);
                }}
              >
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  maxLength={6}
                  placeholder="e.g. K7M2QX"
                  aria-label={t.bookingCode}
                  autoComplete="off"
                  className="h-9 min-w-0 flex-1 rounded-md border border-line bg-field px-3 font-mono text-sm uppercase tracking-widest text-ink placeholder:tracking-normal placeholder:text-muted focus:border-orange focus:outline-none"
                />
                <button type="submit" disabled={bookingBusy || code.trim().length !== 6} className={cn(small, "h-9")}>
                  {t.load}
                </button>
              </form>
              {legs.length > 0 && legs.length <= MAX_LEGS && (
                <button type="button" disabled={bookingBusy} onClick={makeCode} className={cn(small, "h-9 w-fit")}>
                  {bookingBusy ? t.working : t.getCode}
                </button>
              )}
            </>
          )}
        </div>

        {real && !forCustomer && !editing && legs.length > 0 && legs.length <= MAX_LEGS && !legs.some((l) => l.live) && (
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            {!group.open ? (
              <button type="button" onClick={() => setGroup((g) => ({ ...g, open: true }))} className={cn(small, "h-9 w-fit")}>
                👥 Bet with friends: start a group ticket
              </button>
            ) : (
              <div className="flex flex-col gap-2 rounded-md bg-field p-3">
                <span className="text-xs font-semibold">Group ticket: friends chip in, winnings are shared by what each paid.</span>
                <input value={group.title} onChange={(e) => setGroup((g) => ({ ...g, title: e.target.value }))} maxLength={60} placeholder="Name, e.g. Office weekend acca" className="h-9 rounded-md border border-line bg-card px-3 text-sm text-ink focus:border-orange focus:outline-none" />
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-[11px] font-semibold">
                    Pool target (₦)
                    <input value={group.target} onChange={(e) => setGroup((g) => ({ ...g, target: e.target.value }))} inputMode="decimal" className="h-9 rounded-md border border-line bg-card px-3 text-sm font-normal text-ink focus:border-orange focus:outline-none" />
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] font-semibold">
                    Your share (₦)
                    <input value={group.share} onChange={(e) => setGroup((g) => ({ ...g, share: e.target.value }))} inputMode="decimal" className="h-9 rounded-md border border-line bg-card px-3 text-sm font-normal text-ink focus:border-orange focus:outline-none" />
                  </label>
                </div>
                {group.error && <span className="text-xs text-danger">{group.error}</span>}
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={group.busy}
                    onClick={async () => {
                      setGroup((g) => ({ ...g, busy: true, error: undefined }));
                      const r = await createGroupAction(legs.map((l) => l.selectionId), group.title, group.target, group.share);
                      if (r?.code) router.push(`/dashboard/group/${r.code}`);
                      else setGroup((g) => ({ ...g, busy: false, error: r?.error ?? "Couldn't start the group ticket." }));
                    }}
                    className="h-9 rounded-md bg-orange px-4 text-xs font-bold text-white hover:bg-blue disabled:opacity-60"
                  >
                    {group.busy ? "Starting…" : "Start and pay my share"}
                  </button>
                  <button type="button" onClick={() => setGroup((g) => ({ ...g, open: false }))} className={small}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {forCustomer ? (
          <p className="m-0 border-t border-line pt-3 text-xs leading-relaxed text-muted">
            Your balance: <strong className="text-ink">{money(balance)}</strong>
            {real ? "" : " (demo)"}. Only take bets from people aged 18 or over, and never from a customer who is taking a break from betting.
          </p>
        ) : real ? (
          <p className="m-0 border-t border-line pt-3 text-xs leading-relaxed text-muted">
            {t.walletBalance} <strong className="text-ink">{money(balance)}</strong>.{" "}
            <Link prefetch={false} href="/dashboard/wallet#deposit" className="font-semibold">
              {t.addFunds}
            </Link>
            . {t.realNote}{" "}
            <Link prefetch={false} href="/dashboard/limits" className="font-semibold">
              {t.setLimits}
            </Link>
            .
          </p>
        ) : (
          <p className="m-0 border-t border-line pt-3 text-xs leading-relaxed text-muted">
            Demo balance: <strong className="text-ink">{money(balance)}</strong>. This is play money for practice. It can&apos;t be deposited, withdrawn or exchanged for real money.
          </p>
        )}
      </aside>
    </div>
  );
}
