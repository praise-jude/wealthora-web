"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FaXmark } from "react-icons/fa6";
import { placeBetAction, type BetState } from "@/app/actions/bets";
import { cn } from "@/components/ui/cn";
import { combinedOdds, formatOdds, K, MARKETS, MAX_LEGS, MAX_PAYOUT, MAX_STAKE, MIN_STAKE, payoutFor, pickLabel } from "@/lib/betting";
import { formatMoney } from "@/lib/format";

export type SportsFixture = {
  id: string; sport: string; league: string; home: string; away: string; kickoff: string;
  prices: Record<string, { id: string; odds: number; status: string }>;
};

const QUICK = [200, 500, 1000, 2000];

/**
 * Fixtures with odds buttons and a bet slip. The slip only remembers WHICH outcome was picked per match; the odds shown
 * always come from the latest data, so after an odds change the slip shows (and sends) the new price. The server decides.
 */
export function Sportsbook({ fixtures, balance, real }: { fixtures: SportsFixture[]; balance: number; real: boolean }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [stake, setStake] = useState("500");
  const [result, setResult] = useState<BetState>(undefined);
  const [pending, start] = useTransition();

  const legs = useMemo(
    () =>
      fixtures.flatMap((f) => {
        const key = picked[f.id];
        const price = key ? f.prices[key] : undefined;
        if (!key || !price || price.status !== "open") return [];
        const [market, outcome] = key.split(":") as [string, string];
        return [{ fixtureId: f.id, selectionId: price.id, odds: price.odds, match: `${f.home} v ${f.away}`, label: pickLabel(market, outcome, f.home, f.away) }];
      }),
    [fixtures, picked],
  );

  const stakeNum = Number(stake.replace(/,/g, ""));
  const stakeKobo = Number.isFinite(stakeNum) ? Math.round(stakeNum * K) : 0;
  const stakeOk = stakeKobo >= MIN_STAKE && stakeKobo <= MAX_STAKE && stakeKobo <= balance;
  const odds = legs.map((l) => l.odds);
  const potential = legs.length && stakeKobo > 0 ? payoutFor(stakeKobo, odds) : 0;
  const tooBig = potential >= MAX_PAYOUT;

  function toggle(fixtureId: string, key: string) {
    setResult(undefined);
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
    start(async () => {
      const r = await placeBetAction(undefined, form);
      setResult(r);
      if (r?.success) setPicked({});
      router.refresh();
    });
  }

  const leagues = [...new Set(fixtures.map((f) => `${f.sport} · ${f.league}`))];

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-5">
        {leagues.map((league) => (
          <section key={league} aria-label={league} className="overflow-hidden rounded-lg border border-line bg-card">
            <h2 className="m-0 border-b border-line bg-field px-4 py-2.5 text-[13px] font-bold uppercase tracking-wide text-muted">{league}</h2>
            <ul className="m-0 list-none p-0">
              {fixtures
                .filter((f) => `${f.sport} · ${f.league}` === league)
                .map((f) => (
                  <li key={f.id} className="flex flex-col gap-3 border-t border-line-soft p-4 first:border-t-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <span className="text-[15px] font-bold">
                        {f.home} <span className="font-normal text-muted">v</span> {f.away}
                      </span>
                      <span className="text-xs text-muted">{f.kickoff}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-3">
                      {MARKETS.filter((m) => m.outcomes.every((o) => f.prices[`${m.key}:${o.key}`])).map((m) => (
                        <div key={m.key} role="group" aria-label={`${m.label}, ${f.home} v ${f.away}`} className="flex flex-col gap-1.5">
                          <span className="text-[11px] font-semibold text-muted">{m.label}</span>
                          <div className="flex gap-1.5">
                            {m.outcomes.map((o) => {
                              const key = `${m.key}:${o.key}`;
                              const price = f.prices[key]!;
                              const on = picked[f.id] === key;
                              return (
                                <button
                                  key={o.key}
                                  type="button"
                                  aria-pressed={on}
                                  aria-label={`${pickLabel(m.key, o.key, f.home, f.away)} at ${formatOdds(price.odds)}`}
                                  disabled={price.status !== "open"}
                                  onClick={() => toggle(f.id, key)}
                                  className={cn(
                                    "flex h-11 min-w-[64px] flex-col items-center justify-center rounded-md border px-2 text-xs leading-tight disabled:opacity-40",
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
                      ))}
                    </div>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>

      <aside aria-label="Bet slip" className="flex flex-col gap-4 rounded-lg border border-line bg-card p-5 lg:sticky lg:top-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="m-0 text-base font-bold">Bet slip</h2>
          <span className="text-xs text-muted">
            {legs.length === 0 ? "Empty" : legs.length === 1 ? "Single" : `Accumulator · ${legs.length} picks`}
          </span>
        </div>

        {result?.error && (
          <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
            {result.error}
          </p>
        )}
        {result?.success && (
          <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
            {result.success}
          </p>
        )}

        {legs.length === 0 ? (
          <p className="m-0 text-sm leading-relaxed text-muted">Tap any odds to add a pick. Add picks from different matches to build an accumulator.</p>
        ) : (
          <>
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {legs.map((l) => (
                <li key={l.fixtureId} className="flex items-start gap-3 rounded-md bg-field p-3">
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-sm font-semibold">{l.label}</span>
                    <span className="truncate text-xs text-muted">{l.match}</span>
                  </div>
                  <span className="text-sm font-bold tabular-nums">{formatOdds(l.odds)}</span>
                  <button type="button" aria-label={`Remove ${l.label}`} onClick={() => toggle(l.fixtureId, picked[l.fixtureId]!)} className="grid size-6 place-items-center rounded text-muted hover:text-danger">
                    <FaXmark aria-hidden />
                  </button>
                </li>
              ))}
            </ul>

            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              {real ? "Stake (₦)" : "Stake (demo ₦)"}
              <input
                inputMode="decimal"
                value={stake}
                onChange={(e) => setStake(e.target.value)}
                className="h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none"
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {QUICK.map((q) => (
                <button key={q} type="button" onClick={() => setStake(String(q))} className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink hover:border-orange hover:text-orange">
                  {formatMoney(q)}
                </button>
              ))}
            </div>

            <dl className="m-0 flex flex-col gap-2 border-t border-line pt-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Total odds</dt>
                <dd className="m-0 font-bold tabular-nums">{formatOdds(combinedOdds(odds))}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Pays if it wins</dt>
                <dd className="m-0 font-extrabold tabular-nums">{potential ? formatMoney(potential / K, "NGN", 2) : "—"}</dd>
              </div>
            </dl>

            {legs.length > MAX_LEGS && <p className="m-0 text-xs text-danger">A bet can have at most {MAX_LEGS} picks.</p>}
            {tooBig && <p className="m-0 text-xs text-danger">This would pay more than the {formatMoney(MAX_PAYOUT / K)} limit. Lower your stake or remove a pick.</p>}
            {!stakeOk && stakeKobo > balance && <p className="m-0 text-xs text-danger">{real ? "That is more than your wallet balance." : "That is more than your demo balance."}</p>}
            {!stakeOk && stakeKobo <= balance && (
              <p className="m-0 text-xs text-muted">
                Stake between {formatMoney(MIN_STAKE / K)} and {formatMoney(MAX_STAKE / K)}.
              </p>
            )}

            <button
              type="button"
              disabled={pending || !stakeOk || tooBig || legs.length > MAX_LEGS}
              onClick={submit}
              className="h-11 rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60"
            >
              {pending ? "Placing…" : "Place bet"}
            </button>
          </>
        )}
        {real ? (
          <p className="m-0 border-t border-line pt-3 text-xs leading-relaxed text-muted">
            Wallet balance: <strong className="text-ink">{formatMoney(balance / K, "NGN", 2)}</strong>.{" "}
            <Link prefetch={false} href="/dashboard/wallet#deposit" className="font-semibold">
              Add funds
            </Link>
            . Stakes are real money. 18+ only. Bet only what you can afford to lose.
          </p>
        ) : (
          <p className="m-0 border-t border-line pt-3 text-xs leading-relaxed text-muted">
            Demo balance: <strong className="text-ink">{formatMoney(balance / K, "NGN", 2)}</strong>. This is play money for practice. It can&apos;t be deposited, withdrawn or exchanged for real money.
          </p>
        )}
      </aside>
    </div>
  );
}
