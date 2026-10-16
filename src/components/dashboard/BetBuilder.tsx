"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { builderQuoteAction, placeBuilderAction } from "@/app/actions/builder";
import { cn } from "@/components/ui/cn";
import { formatOdds, parseMarket } from "@/lib/betting";

export type BuilderMarket = { market: string; label: string; outcomes: { id: string; label: string; pick: string; odds: number }[] };
/** The score model fitted to this match's prices: expected goals, most likely scores and key chances (0–1). */
export type BuilderAnalysis = { xg: [number, number]; scores: { score: string; p: number }[]; chances: { label: string; p: number }[]; scorers?: { name: string; side: "h" | "a"; p: number }[] };
/** A ready-made build: its picks (selection ids), price and chance. */
export type BuilderPreset = { label: string; ids: string[]; odds: number; chance: number };

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (p: number) => `${p >= 0.995 ? 99 : p < 0.01 ? "<1" : Math.round(p * 100)}%`;
/** Market tabs, like the big bookmakers' Bet Builders. */
const TABS: [string, (family: string) => boolean][] = [
  ["All", () => true],
  ["Popular", (f) => ["1x2", "dc", "btts"].includes(f)],
  ["Goals", (f) => ["ou", "btts", "oe"].includes(f)],
  ["Teams", (f) => ["hts", "ats"].includes(f)],
  ["Handicap", (f) => f === "hc"],
  ["Players", (f) => f === "gs" || f === "bk"],
  ["Cards", (f) => f === "cd" || f === "bk"],
  ["Correct score", (f) => f === "cs"],
];

/** Pick several outcomes from this match and bet on them together, at one price worked out for the combination. */
export function BetBuilder({
  markets, balance, minStake, maxStake, analysis, presets = [], home, away,
}: {
  markets: BuilderMarket[]; balance: number; minStake: number; maxStake: number;
  analysis?: BuilderAnalysis | null; presets?: BuilderPreset[]; home?: string; away?: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState("All");
  const [picked, setPicked] = useState<Record<string, string>>({}); // market → selection id
  const [quote, setQuote] = useState<{ odds?: number; chance?: number; error?: string } | null>(null);
  const [stake, setStake] = useState("500");
  const [msg, setMsg] = useState<{ error?: string; success?: string; ref?: string } | null>(null);
  const [pending, start] = useTransition();
  const ids = Object.values(picked);
  const key = ids.slice().sort().join(",");

  // Re-price whenever the picks change.
  useEffect(() => {
    let live = true;
    const list = key ? key.split(",") : [];
    const t = setTimeout(async () => {
      const q = list.length >= 2 ? await builderQuoteAction(list) : null;
      if (live) setQuote(q);
    }, list.length >= 2 ? 150 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key]);

  const all = markets.flatMap((m) => m.outcomes.map((o) => ({ ...o, market: m.label })));
  const chosen = ids.map((id) => all.find((o) => o.id === id)!).filter(Boolean);
  const stakeKobo = Math.round(Number(stake.replace(/,/g, "")) * 100) || 0;
  const pays = quote?.odds ? Math.floor((stakeKobo * quote.odds) / 100) : 0;
  const multiplied = chosen.reduce((a, o) => a * (o.odds / 100), 1);
  const marketOf = new Map(markets.flatMap((m) => m.outcomes.map((o) => [o.id, m.market] as const)));
  const familyOf = (m: BuilderMarket) => parseMarket(m.market)?.family ?? "";
  const shownMarkets = markets.filter((m) => TABS.find(([t]) => t === tab)![1](familyOf(m)));

  function place() {
    if (!quote?.odds) return;
    setMsg(null);
    start(async () => {
      const r = await placeBuilderAction(ids, quote.odds!, stake);
      setMsg(r);
      if (r.oddsChanged) setQuote(await builderQuoteAction(ids));
      if (r.success) setPicked({});
      router.refresh();
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="flex min-w-0 flex-col gap-4">
        {analysis && (
          <section aria-label="Match analysis" className="flex flex-col gap-3 rounded-lg border border-line bg-field p-3">
            <span className="text-xs font-bold uppercase tracking-wide text-muted">Match analysis</span>
            <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
              <div className="flex items-center gap-3 rounded-md bg-card px-3 py-2">
                <span className="flex flex-col text-center">
                  <span className="text-[11px] text-muted">Expected goals</span>
                  <strong className="text-lg tabular-nums">
                    {analysis.xg[0]} – {analysis.xg[1]}
                  </strong>
                  <span className="max-w-[140px] truncate text-[10px] text-muted">
                    {home} v {away}
                  </span>
                </span>
                <span className="flex flex-col gap-0.5 border-l border-line pl-3">
                  <span className="text-[11px] text-muted">Likely scores</span>
                  {analysis.scores.slice(0, 3).map((x) => (
                    <span key={x.score} className="text-xs tabular-nums">
                      <strong>{x.score}</strong> <span className="text-muted">{pct(x.p)}</span>
                    </span>
                  ))}
                </span>
              </div>
              <ul className="m-0 grid list-none grid-cols-2 gap-1.5 p-0 sm:grid-cols-3">
                {analysis.chances.map((c) => (
                  <li key={c.label} className="flex flex-col gap-1 rounded-md bg-card px-2.5 py-1.5">
                    <span className="flex justify-between gap-2 text-[11px]">
                      <span className="truncate text-muted">{c.label}</span>
                      <strong className="tabular-nums">{pct(c.p)}</strong>
                    </span>
                    <span className="h-1 overflow-hidden rounded-full bg-line" aria-hidden>
                      <span className="block h-full rounded-full bg-orange" style={{ width: `${Math.round(c.p * 100)}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            {analysis.scorers && analysis.scorers.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-[11px] text-muted">Likely scorers:</span>
                {analysis.scorers.map((x) => (
                  <span key={x.name} className="rounded-full bg-card px-2.5 py-1">
                    {x.name} <strong className="tabular-nums">{pct(x.p)}</strong>
                  </span>
                ))}
              </div>
            )}
            <span className="text-[10px] text-muted">From our score model fitted to this match&apos;s odds and players&apos; season numbers. A guide, not a promise.</span>
          </section>
        )}

        {presets.length > 0 && (
          <section aria-label="Popular builds" className="flex flex-col gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wide text-muted">Popular builds</span>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,200px),1fr))] gap-1.5">
              {presets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setPicked(Object.fromEntries(p.ids.map((id) => [marketOf.get(id)!, id])))}
                  className="flex items-center justify-between gap-2 rounded-md border border-line bg-card px-3 py-2 text-left text-xs hover:border-orange"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{p.label}</span>
                    <span className="text-[10px] text-muted">chance {pct(p.chance)}</span>
                  </span>
                  <strong className="flex-none text-sm tabular-nums text-orange">{formatOdds(p.odds)}</strong>
                </button>
              ))}
            </div>
          </section>
        )}

        <div role="tablist" aria-label="Markets" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {TABS.filter(([t, test]) => t === "All" || markets.some((m) => test(familyOf(m)))).map(([t]) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn("flex-none rounded-full border px-3 py-1 text-xs font-semibold", tab === t ? "border-orange bg-orange text-white" : "border-line text-body hover:border-orange")}
            >
              {t}
            </button>
          ))}
        </div>

        {shownMarkets.map((m) => (
          <div key={m.market} className="flex flex-col gap-1.5">
            <span className="text-xs font-bold uppercase tracking-wide text-muted">{m.label}</span>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-1.5">
              {m.outcomes.map((o) => {
                const on = picked[m.market] === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setPicked((p) => (on ? Object.fromEntries(Object.entries(p).filter(([k]) => k !== m.market)) : { ...p, [m.market]: o.id }))}
                    aria-pressed={on}
                    className={cn("flex h-12 flex-col items-center justify-center rounded-md text-sm font-bold", on ? "bg-orange text-white" : "bg-field hover:bg-orange-tint")}
                  >
                    <span className="text-[11px] font-normal opacity-80">{o.label}</span>
                    {formatOdds(o.odds)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <aside className="flex flex-col gap-3 self-start rounded-lg border border-line bg-card p-4 lg:sticky lg:top-4">
        <span className="text-base font-bold">Bet Builder</span>
        {chosen.length === 0 ? (
          <p className="m-0 text-sm text-muted">Pick 2 to 6 outcomes from this match, one per market, and bet on them all together. Or tap a popular build.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
            {chosen.map((o) => (
              <li key={o.id} className="flex justify-between gap-2 rounded-md bg-field px-3 py-1.5">
                <span className="min-w-0">
                  {o.pick}
                  <span className="block text-xs text-muted">{o.market}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {chosen.length >= 2 && quote?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{quote.error}</p>}
        {chosen.length >= 2 && quote?.odds && (
          <div className="flex flex-col gap-0.5 rounded-md bg-orange-tint px-3 py-2">
            <span className="flex items-baseline justify-between gap-2 text-sm">
              <span>
                Bet Builder odds <strong className="text-lg">{formatOdds(quote.odds)}</strong>
              </span>
              {quote.chance !== undefined && <span className="text-xs text-muted">chance all win {pct(quote.chance)}</span>}
            </span>
            <span className="text-xs text-muted">
              Priced together, because these picks affect each other{quote.odds < Math.floor(multiplied * 100) ? ` (separately they would multiply to ${multiplied.toFixed(2)})` : ""}.
            </span>
          </div>
        )}
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Stake (₦{(minStake / 100).toLocaleString("en-US")} to ₦{(maxStake / 100).toLocaleString("en-US")}) · wallet {naira(balance)}
          <input value={stake} onChange={(e) => setStake(e.target.value)} inputMode="decimal" className="h-11 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
        </label>
        {pays > 0 && (
          <span className="text-sm">
            Pays <strong>{naira(pays)}</strong> if every pick wins
          </span>
        )}
        <button type="button" disabled={pending || !quote?.odds || chosen.length < 2} onClick={place} className="h-12 rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60">
          {pending ? "Placing…" : "Place Bet Builder"}
        </button>
        {msg?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
        {msg?.success && (
          <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
            {msg.success}
            {msg.ref && (
              <a href={`/dashboard/receipt/${msg.ref}`} className="mt-1 block font-bold underline">
                Print receipt
              </a>
            )}
          </p>
        )}
        <p className="m-0 text-xs text-muted">Every pick must win. Closes at kick-off. No cash-out or boost on Bet Builders. 18+ only.</p>
      </aside>
    </div>
  );
}
