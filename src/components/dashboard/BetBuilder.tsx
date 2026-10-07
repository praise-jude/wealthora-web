"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { builderQuoteAction, placeBuilderAction } from "@/app/actions/builder";
import { cn } from "@/components/ui/cn";
import { formatOdds } from "@/lib/betting";

export type BuilderMarket = { market: string; label: string; outcomes: { id: string; label: string; pick: string; odds: number }[] };
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Pick several outcomes from this match and bet on them together, at one price worked out for the combination. */
export function BetBuilder({ markets, balance, minStake, maxStake }: { markets: BuilderMarket[]; balance: number; minStake: number; maxStake: number }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Record<string, string>>({}); // market → selection id
  const [quote, setQuote] = useState<{ odds?: number; error?: string } | null>(null);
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
      <div className="flex min-w-0 flex-col gap-3">
        {markets.map((m) => (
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
          <p className="m-0 text-sm text-muted">Pick 2 to 6 outcomes from this match, one per market, and bet on them all together.</p>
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
            <span className="text-sm">
              Bet Builder odds <strong className="text-lg">{formatOdds(quote.odds)}</strong>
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
        {pays > 0 && <span className="text-sm">Pays <strong>{naira(pays)}</strong> if every pick wins</span>}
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
