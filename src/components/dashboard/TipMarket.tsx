"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buyTipAction, sellTipAction } from "@/app/actions/tipmarket";
import type { Leg, MarketTip } from "@/server/tipmarket";

type FixtureOpt = { id: string; match: string; league: string; startsAt: string; picks: { selectionId: string; label: string; odds: number }[] };
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const odds = (x: number) => (x / 100).toFixed(2);
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";
const rate = (r: { won: number; lost: number }) => (r.won + r.lost ? `${r.won}/${r.won + r.lost} won` : "new tipster");

function Picks({ legs }: { legs: Leg[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {legs.map((l) => (
        <li key={l.selectionId} className="flex items-center justify-between gap-2 rounded-md bg-field px-3 py-1.5 text-xs">
          <span className="min-w-0">
            <strong>{l.label}</strong> <span className="text-muted">· {l.match}</span>
          </span>
          <span className={`flex-none font-bold ${l.status === "won" ? "text-success" : l.status === "lost" ? "text-danger" : ""}`}>{l.status === "open" ? odds(l.odds) : l.status}</span>
        </li>
      ))}
    </ul>
  );
}

export function TipMarket({ tips, owned, ownLegs, isTipster, fixtures, mine, earned, results, cutPct }: {
  tips: MarketTip[]; owned: string[]; ownLegs: Record<string, Leg[]>; isTipster: boolean; fixtures: FixtureOpt[]; mine: MarketTip[]; earned: number; results: (MarketTip & { picks: Leg[] })[]; cutPct: number;
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [revealed, setRevealed] = useState<Record<string, Leg[]>>(ownLegs);
  const [legs, setLegs] = useState<{ selectionId: string; text: string }[]>([]);
  const [fx, setFx] = useState(fixtures[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [price, setPrice] = useState("500");
  const [pending, run] = useTransition();
  const f = fixtures.find((x) => x.id === fx);
  const total = legs.reduce((t, l) => t * (fixtures.flatMap((x) => x.picks).find((p) => p.selectionId === l.selectionId)?.odds ?? 100) / 100, 1);

  return (
    <div className="flex flex-col gap-5">
      {msg && <p role="status" className={`m-0 rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>{msg.text}</p>}

      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-lg font-extrabold">Slips on sale</h2>
        {tips.length === 0 ? (
          <p className="m-0 rounded-lg border border-line bg-card p-4 text-sm text-muted">No slips on sale right now. Check back before the weekend games.</p>
        ) : (
          <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
            {tips.map((t) => {
              const have = revealed[t.id];
              return (
                <li key={t.id} className="flex flex-col gap-2 rounded-xl border border-line bg-card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex min-w-0 flex-col">
                      <strong className="truncate text-base">{t.title}</strong>
                      <span className="text-xs text-muted">
                        by {t.tipster} · {rate(t.record)} · {t.sales} sold
                      </span>
                    </span>
                    <span className="flex-none rounded-full bg-orange-tint px-3 py-1 text-sm font-extrabold text-orange">{naira(t.price)}</span>
                  </div>
                  <span className="text-sm text-body">
                    {t.legs} pick{t.legs === 1 ? "" : "s"} · total odds about {odds(t.odds)} · first match {when(t.startsAt)}
                  </span>
                  {t.note && <span className="text-xs text-muted">“{t.note}”</span>}
                  {have ? (
                    <Picks legs={have} />
                  ) : (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        confirm(`Pay ${naira(t.price)} from your wallet for "${t.title}"? Picks are predictions, not guarantees.`) &&
                        run(async () => {
                          const r = await buyTipAction(t.id);
                          setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
                          if (r.ok && r.legs) setRevealed((x) => ({ ...x, [t.id]: r.legs! }));
                          router.refresh();
                        })
                      }
                      className="h-10 rounded-lg bg-orange text-sm font-bold text-white disabled:opacity-60"
                    >
                      Buy for {naira(t.price)}
                    </button>
                  )}
                  {owned.includes(t.id) && !have && <span className="text-xs text-success">You own this slip.</span>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {isTipster ? (
        <section className="flex flex-col gap-3 rounded-xl border border-line bg-card p-5">
          <h2 className="m-0 text-lg font-extrabold">Sell a slip</h2>
          <p className="m-0 text-sm text-body">
            Pick up to 10 outcomes, set your price, and earn {100 - cutPct}% of every sale straight into your wallet. Your graded record shows on every slip, so honest tipsters sell more.
          </p>
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <select value={fx} onChange={(e) => setFx(e.target.value)} className={input} aria-label="Match">
              {fixtures.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.match} · {when(x.startsAt)}
                </option>
              ))}
            </select>
            <select id="pick" className={input} aria-label="Pick" defaultValue="">
              <option value="" disabled>
                Choose a pick
              </option>
              {f?.picks.map((p) => (
                <option key={p.selectionId} value={p.selectionId}>
                  {p.label} @ {odds(p.odds)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const sel = (document.getElementById("pick") as HTMLSelectElement | null)?.value;
                const p = f?.picks.find((x) => x.selectionId === sel);
                if (!f || !p) return;
                setLegs((ls) => [...ls.filter((l) => !l.text.endsWith(f.match)), { selectionId: p.selectionId, text: `${p.label} @ ${odds(p.odds)} · ${f.match}` }].slice(0, 10));
              }}
              className="h-10 rounded-lg border border-orange px-4 text-sm font-bold text-orange"
            >
              Add pick
            </button>
          </div>
          {legs.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {legs.map((l) => (
                <li key={l.selectionId} className="flex items-center justify-between gap-2 rounded-md bg-field px-3 py-1.5 text-xs">
                  {l.text}
                  <button type="button" onClick={() => setLegs((ls) => ls.filter((x) => x.selectionId !== l.selectionId))} className="text-danger">
                    Remove
                  </button>
                </li>
              ))}
              <li className="text-xs font-bold">Total odds about {total.toFixed(2)}</li>
            </ul>
          )}
          <div className="grid gap-2 sm:grid-cols-[1fr_160px]">
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Title, e.g. Saturday 3-fold" className={input} />
            <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" placeholder="Price ₦" className={input} aria-label="Price in naira" />
          </div>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Short note for buyers (optional)" className={input} />
          <button
            type="button"
            disabled={pending || legs.length === 0}
            onClick={() =>
              run(async () => {
                const r = await sellTipAction({ selectionIds: legs.map((l) => l.selectionId), title, note, price });
                setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
                if (r.ok) {
                  setLegs([]);
                  setTitle("");
                  setNote("");
                }
                router.refresh();
              })
            }
            className="h-11 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white disabled:opacity-50"
          >
            Put on sale
          </button>
          {mine.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-line pt-3">
              <strong className="text-sm">Your slips · earned {naira(earned)} in total</strong>
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs">
                {mine.map((t) => (
                  <li key={t.id} className="flex justify-between gap-2 rounded-md bg-field px-3 py-1.5">
                    <span>
                      {t.title} · {naira(t.price)} · {t.sales} sold
                    </span>
                    <strong className={t.status === "won" ? "text-success" : t.status === "lost" ? "text-danger" : ""}>{t.status}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ) : (
        <p className="m-0 rounded-lg border border-line bg-card p-4 text-sm text-body">
          Want to sell your own slips? Make your profile public in <Link href="/dashboard/tipsters">Tipsters</Link>, then come back here.
        </p>
      )}

      {results.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="m-0 text-lg font-extrabold">Recent results</h2>
          <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
            {results.map((t) => (
              <li key={t.id} className="flex flex-col gap-2 rounded-xl border border-line bg-card p-4">
                <span className="flex items-center justify-between gap-2">
                  <strong>
                    {t.title} <span className="font-normal text-muted">· {t.tipster}</span>
                  </strong>
                  <span className={`text-sm font-extrabold ${t.status === "won" ? "text-success" : t.status === "lost" ? "text-danger" : "text-muted"}`}>{t.status.toUpperCase()}</span>
                </span>
                <Picks legs={t.picks} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
