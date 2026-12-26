import type { Metadata } from "next";
import { halfTips } from "@/server/halftips";
import { cornerTips } from "@/server/corners";
import { ProWatermark } from "@/components/ProWatermark";
import { CopyTipsText } from "@/components/CopyTipsText";
import { tipsAsText } from "@/lib/tipstext";
import Link from "next/link";
import { FaCheck, FaGem, FaTelegram, FaWandMagicSparkles, FaWhatsapp, FaXmark, FaXTwitter } from "react-icons/fa6";
import { ButtonLink } from "@/components/ui/Button";
import { formatOdds } from "@/lib/betting";
import { site } from "@/lib/site";
import { get, getMany, ttl } from "@/server/appwrite";
import { matchPath, matchSlug } from "@/server/matchpages";
import { ensureTips, gradeTips, proAcca, proTipCount, tipsDay, tipsFor, tipsRecord, yesterdayResults, type Tip } from "@/server/aitips";
import { proUntil } from "@/server/tipspro";
import { TipsAlertButton } from "@/components/TipsAlertButton";
import { predictionBoard, sideTipsOn } from "@/server/tipsboard";
import { vapidKeys } from "@/server/push";
import { AdSlot } from "@/components/AdSlot";
import { ProTipsCard } from "@/components/ProTipsCard";
import { BillsPromo } from "@/components/BillsPromo";
import { ShareStatus } from "@/components/landing/ShareStatus";
import { TelegramJoin } from "@/components/TelegramJoin";
import { PredictPromo } from "@/components/landing/PredictPromo";
import { currentRound } from "@/server/predict";
import { getCurrentUser } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { billServices, billsEnabled } from "@/server/bills";
import { aiOff, gameOff } from "@/server/gamecontrols";

export const dynamic = "force-dynamic";

const pct = (perMille: number) => `${Math.round(perMille / 10)}%`;
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" });
/** A result's kick-off, Nigerian time: "Tue 24 Nov · 20:00". */
const kickoff = (iso: string) => `${new Date(iso).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short" })} · ${time(iso)}`;
const longDay =(day: string) => new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });

export async function generateMetadata(): Promise<Metadata> {
  const day = tipsDay();
  return {
    title: `AI Football Tips Today (${longDay(day)})`,
    description: "Free daily football predictions from the Wealthora AI model: the chance of every tip, a one-line reason, and an honest record of hits and misses.",
    alternates: { canonical: `${site.url}/tips` },
    openGraph: { title: "Wealthora AI Tips: today's football predictions", description: "Free daily predictions with the chance of each tip and an honest track record.", url: `${site.url}/tips` },
  };
}

/** Make today's tips and grade finished ones at most every 10 minutes, however many people visit. */
const refresh = () => ttl("aitips:refresh", 10 * 60_000, async () => {
  await gradeTips().catch(() => 0);
  await ensureTips().catch(() => 0);
  return true;
});

function TipCard({ t, big, canBet, video, href }: { t: Tip; big?: boolean; canBet?: boolean; video?: string | null; href?: string }) {
  const done = t.result !== "pending";
  return (
    <li className={`flex flex-col gap-2 rounded-xl border bg-card p-4 shadow-card ${big ? "border-orange" : "border-line"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          {t.league} · {time(t.startsAt)}
        </span>
        {done ? (
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold ${t.result === "won" ? "bg-success-tint text-success" : t.result === "lost" ? "bg-danger-tint text-danger" : "bg-field text-body"}`}>
            {t.result === "won" ? <FaCheck aria-hidden /> : t.result === "lost" ? <FaXmark aria-hidden /> : null}
            {t.result === "won" ? "Won" : t.result === "lost" ? "Lost" : t.result === "withdrawn" ? "Withdrawn before kick-off" : "Void"}
            {t.score ? ` · ${t.score}` : ""}
          </span>
        ) : (
          <span className="rounded-full bg-orange-tint px-2 py-0.5 font-bold text-orange">{pct(t.chance)} chance</span>
        )}
      </div>
      <strong className={big ? "text-xl" : "text-base"}>
        {href ? (
          <Link href={href} prefetch={false} className="text-ink">
            {t.match}
          </Link>
        ) : (
          t.match
        )}
      </strong>
      {video && t.result === "pending" && (
        <a href={video} className="w-fit rounded bg-danger px-2 py-0.5 text-xs font-extrabold text-white no-underline">
          📺 Watch this match live
        </a>
      )}
      <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-lg font-extrabold text-orange">{t.label}</span>
        {t.odds && <span className="text-sm text-muted">odds {formatOdds(t.odds)}</span>}
        {/* The lowest price worth taking: below it the pick loses money over time (1 ÷ its chance). */}
        <span className="text-sm font-semibold text-success" title="Bet only at this price or higher: below it the pick loses money over time.">fair odds {(1000 / t.chance).toFixed(2)}</span>
      </span>
      <span className="text-xs text-muted">Bet only at {(1000 / t.chance).toFixed(2)} or higher. Compare bookmakers: the best price makes the biggest difference.</span>
      {t.reason && <p className="m-0 text-sm leading-relaxed text-body">{t.reason}</p>}
      <span className="text-xs text-muted">Model&apos;s expected goals: {t.xg}</span>
      {canBet && t.result === "pending" && (
        <a href={`/dashboard/tip-bet?t=${t.id}`} className="mt-1 inline-flex h-9 w-fit items-center rounded-lg bg-orange px-4 text-sm font-bold text-white no-underline hover:bg-blue">
          Bet this tip
        </a>
      )}
    </li>
  );
}

export default async function TipsPage({ searchParams }: PageProps<"/tips">) {
  // A friend's shared link (?ref=CODE) carries their referral code into sign-up.
  const { ref, bet } = await searchParams;
  const canBet = (await getSettings()).realBetting;
  const signUp = typeof ref === "string" && /^[A-Za-z0-9-]{3,24}$/.test(ref) ? `/sign-up?ref=${encodeURIComponent(ref)}` : "/sign-up";
  if (await aiOff("tips"))
    return (
      <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(48px,8vw,96px)]">
        <div className="mx-auto flex max-w-[640px] flex-col items-center gap-4 text-center">
          <FaWandMagicSparkles aria-hidden className="text-4xl text-orange" />
          <h1 className="m-0 text-[clamp(26px,4vw,36px)] font-extrabold">AI Tips are taking a break</h1>
          <p className="m-0 leading-relaxed text-body">Our free daily football predictions will be back soon. Create a free account and we&apos;ll be ready for you.</p>
          <ButtonLink href={signUp} shape="lg">
            Create free account
          </ButtonLink>
        </div>
      </section>
    );
  await refresh();
  const day = tipsDay();
  const [tips, record, viewer, round] = await Promise.all([tipsFor(day), tipsRecord(30), getCurrentUser().catch(() => null), currentRound().catch(() => null)]);
  // Tips whose match has live video link to its match page (where the player is).
  // AI Tips Pro: members with Pro see the extra tips and the Pro accumulator; others see how many are waiting.
  // (Switching Pro sales off doesn't take the extras away from members who already paid.)
  const pro = viewer ? Boolean(await proUntil(viewer.id).catch(() => null)) : false;
  const allTips = pro ? await tipsFor(day, true) : tips;
  const proTips = allTips.filter((t) => t.pro);
  const lockedPro = pro ? 0 : await proTipCount(day).catch(() => 0);
  // The locked preview shows only which matches have Pro tips (league and teams), never the picks.
  const lockedList = !pro && lockedPro > 0 ? (await tipsFor(day, true).catch(() => [])).filter((t) => t.pro && t.result === "pending").map((t) => ({ league: t.league, match: t.match })) : [];
  const proCfg = await getSettings();
  const ct = await cornerTips().catch(() => ({ today: [], recent: [], won: 0, lost: 0 }));
  const hf = await halfTips().catch(() => ({ today: [], recent: [], won: 0, lost: 0 }));
  // Everything the AI predicts, counted together: match tips, first-half tips and corner tips.
  const board = predictionBoard(record, hf, ct);
  const bigAcca = pro ? proAcca(allTips) : null;
  const fx = allTips.length ? await getMany<{ home: string; away: string; stream_url: string | null; status: string }>("fixtures", allTips.map((t) => t.fixtureId)).catch(() => new Map()) : new Map();
  const videos = new Map<string, string>();
  for (const [id, f] of fx) if (f.stream_url && f.status !== "settled" && f.status !== "void") videos.set(id, matchPath({ id, slug: matchSlug(f) }));
  // Each tip links to its match page (prediction, odds, live score): internal links Google follows to the match pages.
  const pages = new Map<string, string>();
  for (const [id, f] of fx) if (f.status !== "void") pages.set(id, matchPath({ id, slug: matchSlug(f) }));
  const [top, ...rest] = tips;
  // Tips-only leagues have betting closed: no bet button, and they stay out of the treble.
  const bettable = (t: Tip) => fx.get(t.fixtureId)?.status === "open";
  const acca = tips.filter((t, i, all) => t.result === "pending" && bettable(t) && all.findIndex((x) => x.match === t.match) === i).slice(0, 3);
  const accaChance = acca.length === 3 ? acca.reduce((p, t) => p * (t.chance / 1000), 1) : 0;
  // One-tap morning alert for signed-in members who don't get it yet.
  const wantsAlert = viewer ? !(await get<{ notify_tips: boolean | null }>("users", viewer.id).catch(() => null))?.notify_tips : false;
  const pushKey = wantsAlert ? ((await vapidKeys().catch(() => null))?.publicKey ?? null) : null;
  // "Share our results": yesterday's graded tips, free and Pro, as a WhatsApp message (only when the day went well).
  const yd = await yesterdayResults().catch(() => null);
  const ydSide = yd ? await sideTipsOn(yd.day).catch(() => null) : null;
  const ydAll = yd ? { n: yd.free.n + yd.pro.n + (ydSide?.half.n ?? 0) + (ydSide?.corners.n ?? 0), won: yd.free.won + yd.pro.won + (ydSide?.half.won ?? 0) + (ydSide?.corners.won ?? 0) } : null;
  const resultsShare =
    yd && ydAll && ydAll.n >= 3 && ydAll.won / ydAll.n >= 0.6
      ? [
          `✅ Wealthora AI Tips won ${ydAll.won} of ${ydAll.n} yesterday (${longDay(yd.day)})`,
          yd.free.n ? `• Free tips: ${yd.free.won} of ${yd.free.n}` : "",
          yd.pro.n ? `• 💎 Pro tips: ${yd.pro.won} of ${yd.pro.n}` : "",
          ydSide?.half.n ? `• First-half tips: ${ydSide.half.won} of ${ydSide.half.n}` : "",
          ydSide?.corners.n ? `• Corner tips: ${ydSide.corners.won} of ${ydSide.corners.n}` : "",
          `Every tip, won or lost, is on our record. Today's free tips: ${site.url}/tips${viewer ? `?ref=${viewer.referralCode}` : ""}`,
          "18+ · predictions, not guarantees",
        ].filter(Boolean).join("\n")
      : null;
  const share = [`⚽ Wealthora AI Tips, ${longDay(day)}`, ...tips.slice(0, 5).map((t) => `• ${t.match}: ${t.label} (${pct(t.chance)})`), `More tips and our honest record: ${site.url}/tips${viewer ? `?ref=${viewer.referralCode}` : ""}`, "18+ · predictions, not guarantees"].join("\n");

  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,72px)]">
      <div className="mx-auto flex max-w-[960px] flex-col gap-8">
        <div className="flex flex-col gap-3">
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-orange-tint px-3 py-1 text-xs font-bold uppercase tracking-wide text-orange">
            <FaWandMagicSparkles aria-hidden /> Wealthora AI Tips · free
          </span>
          <h1 className="m-0 text-[clamp(28px,4vw,42px)] font-extrabold leading-tight">Today&apos;s football tips</h1>
          <p className="m-0 max-w-2xl leading-relaxed text-body">
            {longDay(day)}. Our model reads every match&apos;s prices, works out the chance of each result and picks the most likely outcomes. Every tip shows its chance, and
            we grade every one after full time. No tip is ever sure: bet only what you can afford to lose.
          </p>
          <ShareStatus refCode={viewer?.referralCode ?? null} text={share} />
          <div className="flex flex-wrap gap-2">
            <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg bg-success px-4 text-sm font-bold text-white no-underline">
              <FaWhatsapp aria-hidden /> Share on WhatsApp
            </a>
            <a href={`https://t.me/share/url?url=${encodeURIComponent(`${site.url}/tips`)}&text=${encodeURIComponent(share)}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#229ED9] px-4 text-sm font-bold text-white no-underline">
              <FaTelegram aria-hidden /> Telegram
            </a>
            <a href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(share.slice(0, 250))}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg bg-black px-4 text-sm font-bold text-white no-underline ring-1 ring-white/20">
              <FaXTwitter aria-hidden /> Post
            </a>
          </div>
        </div>

        {wantsAlert && <TipsAlertButton pushKey={pushKey} />}
        <TelegramJoin />
        {bet === "gone" && <p className="m-0 rounded-lg bg-danger-tint px-4 py-3 text-sm text-danger">That tip can&apos;t be bet on any more: its match has started or its price changed.</p>}
        {bet === "off" && <p className="m-0 rounded-lg bg-field px-4 py-3 text-sm text-body">Betting is paused for now. The tips stay free to follow.</p>}
        <div className="grid grid-cols-3 gap-2 sm:gap-3" aria-label="Our record">
          <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-line bg-card p-3 sm:p-4">
            <span className="text-xs text-muted">Hit rate (30 days)</span>
            <span className="text-2xl font-extrabold tabular-nums sm:text-3xl">{board.rate === null ? "–" : `${board.rate}%`}</span>
          </div>
          <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-line bg-card p-3 sm:p-4">
            <span className="text-xs text-muted">Won</span>
            <span className="text-2xl font-extrabold tabular-nums sm:text-3xl text-success">{board.won}</span>
          </div>
          <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-line bg-card p-3 sm:p-4">
            <span className="text-xs text-muted">Lost</span>
            <span className="text-2xl font-extrabold tabular-nums sm:text-3xl text-danger">{board.lost}</span>
          </div>
        </div>
        <ul className="m-0 -mt-3 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-3" aria-label="Record by type of tip">
          {board.parts.map((p) => (
            <li key={p.name} className="flex items-center justify-between gap-2 rounded-lg bg-field px-3 py-2 text-sm">
              <span className="font-bold">{p.name === "Match" ? "Match tips" : p.name === "First half" ? "First-half tips" : "Corner tips"}</span>
              <span className="tabular-nums text-body">
                {p.rate === null ? "–" : `${p.rate}%`} · {p.won} won, {p.lost} lost
              </span>
            </li>
          ))}
        </ul>
        {record.money && (
          <p className="m-0 -mt-3 text-sm text-body">
            ₦1,000 on each of the last {record.money.bets} match tips at the odds shown (average {record.money.avgOdds.toFixed(2)}) would be{" "}
            <strong className={record.money.profit >= 0 ? "text-success" : "text-danger"}>
              {record.money.profit >= 0 ? "+" : "−"}₦{Math.abs(record.money.profit).toLocaleString("en-US")} ({record.money.profit >= 0 ? "+" : "−"}
              {Math.abs(record.money.roi * 100).toFixed(1)}%)
            </strong>
            . Wins and losses included. First-half and corner tips have no bookmaker price stored, so they aren&apos;t in this money figure.
          </p>
        )}
        <p className="m-0 -mt-3 text-xs text-muted">Tips from Belgium, Turkey, Greece, Scotland and the lower divisions are tips only (no betting here), and their results come in 3–6 days after the match.</p>

        {tips.length === 0 ? (
          <p className="m-0 rounded-xl border border-line bg-card p-6 text-body">Today&apos;s tips are being prepared. Check back soon, or see our latest results below.</p>
        ) : (
          <>
            {top && (
              <div className="flex flex-col gap-2">
                <h2 className="m-0 text-xl font-extrabold">Top pick of the day</h2>
                <ul className="m-0 list-none p-0">
                  <TipCard t={top} big canBet={canBet && bettable(top)} video={videos.get(top.fixtureId)} href={pages.get(top.fixtureId)} />
                </ul>
              </div>
            )}
            {acca.length === 3 && (
              <div className="flex flex-col gap-2 rounded-xl border border-line bg-card p-4">
                <h2 className="m-0 text-lg font-extrabold">Treble idea</h2>
                <p className="m-0 text-sm text-body">{acca.map((t) => `${t.label} (${t.match})`).join(" + ")}</p>
                <span className="text-xs text-muted">All three win together about {Math.round(accaChance * 100)}% of the time. Accumulators are riskier than single tips.</span>
                {canBet && (
                  <a href={`/dashboard/tip-bet?t=${acca.map((t) => t.id).join(",")}`} className="inline-flex h-9 w-fit items-center rounded-lg bg-orange px-4 text-sm font-bold text-white no-underline hover:bg-blue">
                    Bet the treble
                  </a>
                )}
              </div>
            )}
            {pro && (
              <div id="pro" className="relative flex scroll-mt-24 flex-col gap-3 rounded-2xl border border-orange bg-card p-4">
                {/* Each Pro member's number across their Pro tips: a shared screenshot shows whose account it came from. */}
                {viewer && <ProWatermark member={String(viewer.number)} />}
                <h2 className="m-0 flex items-center gap-2 text-xl font-extrabold">
                  <FaGem aria-hidden className="text-orange" /> Your Pro tips today
                </h2>
                <CopyTipsText text={tipsAsText(day, allTips, bigAcca)} title="Copy all today's tips as text (free + Pro)" />
                {bigAcca && (
                  <div className="flex flex-col gap-1.5 rounded-xl bg-field p-3">
                    <strong>Pro accumulator (4 picks)</strong>
                    <span className="text-sm text-body">{bigAcca.legs.map((t) => `${t.label} (${t.match})`).join(" + ")}</span>
                    <span className="text-xs text-muted">
                      All four win together about {Math.round(bigAcca.chance * 100)}% of the time{bigAcca.odds ? `, at total odds of about ${formatOdds(bigAcca.odds)}` : ""}. Accumulators are riskier than single tips.
                    </span>
                    {canBet && (
                      <a href={`/dashboard/tip-bet?t=${bigAcca.legs.map((t) => t.id).join(",")}`} className="inline-flex h-9 w-fit items-center rounded-lg bg-orange px-4 text-sm font-bold text-white no-underline hover:bg-blue">
                        Bet the accumulator
                      </a>
                    )}
                  </div>
                )}
                {proTips.length === 0 ? (
                  <p className="m-0 text-sm text-muted">Today&apos;s Pro tips are being prepared. Check back soon.</p>
                ) : (
                  <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
                    {proTips.map((t) => (
                      <TipCard key={t.id} t={t} canBet={canBet && bettable(t)} video={videos.get(t.fixtureId)} href={pages.get(t.fixtureId)} />
                    ))}
                  </ul>
                )}
              </div>
            )}
            {(hf.today.length > 0 || hf.won + hf.lost > 0) && (
              <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="m-0 text-xl font-extrabold">⏱ First-half tips</h2>
                  {hf.won + hf.lost > 0 && <span className="text-sm text-body">Last 30 days: {hf.won} won · {hf.lost} lost ({Math.round((hf.won / (hf.won + hf.lost)) * 100)}%)</span>}
                </div>
                {hf.today.length === 0 ? (
                  <p className="m-0 text-sm text-muted">No first-half tips today.</p>
                ) : (
                  <ul className="m-0 grid list-none gap-2 p-0 md:grid-cols-2">
                    {hf.today.map((t) => (
                      <li key={t.id} className="flex flex-col gap-0.5 rounded-xl bg-field p-3 text-sm">
                        <span className="text-xs text-muted">{t.league} · {new Date(t.startsAt).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" })}</span>
                        <strong>{t.match}</strong>
                        <span className="font-bold text-orange">{t.label} <span className="font-semibold text-muted">· {Math.round(t.chance * 100)}%</span></span>
                        {t.result !== "pending" && <span className={t.result === "won" ? "text-success" : t.result === "lost" ? "text-danger" : "text-muted"}>{t.result === "won" ? "Won" : t.result === "lost" ? "Lost" : "Void"}{t.ht ? ` · half time ${t.ht}` : ""}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="m-0 text-xs text-muted">Counted in our record above. These chances come from our model alone, without a bookmaker price to check them.</p>
              </div>
            )}
            {(ct.today.length > 0 || ct.won + ct.lost > 0) && (
              <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="m-0 text-xl font-extrabold">🚩 Corner tips</h2>
                  {ct.won + ct.lost > 0 && <span className="text-sm text-body">Last 30 days: {ct.won} won · {ct.lost} lost ({Math.round((ct.won / (ct.won + ct.lost)) * 100)}%)</span>}
                </div>
                {ct.today.length === 0 ? (
                  <p className="m-0 text-sm text-muted">No corner tips today.</p>
                ) : (
                  <ul className="m-0 grid list-none gap-2 p-0 md:grid-cols-2">
                    {ct.today.map((t) => (
                      <li key={t.id} className="flex flex-col gap-0.5 rounded-xl bg-field p-3 text-sm">
                        <span className="text-xs text-muted">{t.league} · {new Date(t.startsAt).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" })}</span>
                        <strong>{t.match}</strong>
                        <span className="font-bold text-orange">{t.pick === "over" ? "Over" : "Under"} {t.line} corners <span className="font-semibold text-muted">· {Math.round(t.chance * 100)}%</span></span>
                        {t.result !== "pending" && <span className={t.result === "won" ? "text-success" : "text-danger"}>{t.result === "won" ? "Won" : t.result === "lost" ? "Lost" : "Void"}{t.actual != null ? ` · ${t.actual} corners` : ""}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="m-0 text-xs text-muted">Counted in our record above once graded, a few days after each match, when the corner counts are published.</p>
              </div>
            )}
            {!pro && lockedPro > 0 && (
              <ProTipsCard
                count={lockedPro}
                locked={lockedList}
                weekPrice={proCfg.proWeekPrice}
                monthPrice={proCfg.proMonthPrice}
                record={record}
                href={viewer ? "/dashboard/tips-pro" : "/sign-up?next=%2Fdashboard%2Ftips-pro"}
              />
            )}
            <Link href="/pro-record" className="w-fit text-sm font-bold text-blue">
              See every Pro tip we have made, won and lost →
            </Link>
            <AdSlot slot="tips" />
            {rest.length > 0 && (
              <div className="flex flex-col gap-2">
                <h2 className="m-0 text-xl font-extrabold">More tips today</h2>
                <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
                  {rest.map((t) => (
                    <TipCard key={t.id} t={t} canBet={canBet && bettable(t)} video={videos.get(t.fixtureId)} href={pages.get(t.fixtureId)} />
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        {board.recent.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="m-0 text-xl font-extrabold">Latest results</h2>
              {resultsShare && yd && ydAll && (
                <a href={`https://wa.me/?text=${encodeURIComponent(resultsShare)}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-2 rounded-lg bg-success px-3 text-sm font-bold text-white no-underline">
                  <FaWhatsapp aria-hidden /> Share: we won {ydAll.won} of {ydAll.n} yesterday
                </a>
              )}
            </div>
            <ul className="m-0 flex list-none flex-col divide-y divide-line rounded-xl border border-line bg-card p-0">
              {board.recent.map((t) => (
                <li key={`${t.kind}${t.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="mr-2 rounded bg-field px-1.5 py-0.5 text-xs font-bold text-muted">{t.kind}</span>
                    <strong>{t.label}</strong> <span className="text-muted">· {t.match}</span>
                    <span className="mt-0.5 block text-xs text-muted">{kickoff(t.startsAt)}</span>
                  </span>
                  <span className={`inline-flex items-center gap-1 font-bold ${t.result === "won" ? "text-success" : "text-danger"}`}>
                    {t.result === "won" ? <FaCheck aria-hidden /> : <FaXmark aria-hidden />} {t.score}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {round?.editable && <PredictPromo round={round} signedIn={Boolean(viewer)} />}
        {!(await gameOff("bills")) && <BillsPromo live={billsEnabled()} pins={billServices().education.length > 0} signedIn={false} compact />}

        <div className="flex flex-col items-start gap-3 rounded-xl bg-[linear-gradient(135deg,#1e1b4b,#7c2d12)] p-6 text-white">
          <strong className="text-xl">Get the tips first</strong>
          <p className="m-0 text-sm text-white/85">Create a free {site.name} account to save your favourite teams, ask Wealthora AI about any match and be ready when betting opens.</p>
          <ButtonLink href={signUp} shape="lg">
            Create free account
          </ButtonLink>
        </div>

        <p className="m-0 text-xs leading-relaxed text-muted">
          How it works: tips come from a statistical model of each match&apos;s prices (expected goals for each side), not inside information. The short reasons are written by
          AI from the model&apos;s numbers only. Past results don&apos;t promise future ones. 18+ only. If gambling stops being fun, see{" "}
          <Link href="/legal/responsible-gambling">Bet responsibly</Link>.
        </p>
      </div>
    </section>
  );
}
