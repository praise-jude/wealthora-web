"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { realityTodayAction } from "@/app/actions/rg";
import { signOut } from "@/app/actions/auth";

const KEY = "wb_session_start";
const naira = (k: number) => `₦${(Math.abs(k) / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

/**
 * Reality check (safer gambling): every `minutes` of a session a reminder shows how long the member has been on the site and what
 * bets and games have won or cost them today. "Keep playing" closes it until the next one. The session starts when the tab first
 * opens the dashboard (kept per tab, so a new visit starts again).
 */
export function RealityCheck({ minutes }: { minutes: number }) {
  const [show, setShow] = useState<{ played: number; loss: number | null } | null>(null);
  useEffect(() => {
    if (!minutes) return;
    let start = Date.now();
    try {
      const saved = Number(sessionStorage.getItem(KEY));
      if (saved && Date.now() - saved < 12 * 3_600_000) start = saved;
      else sessionStorage.setItem(KEY, String(start));
    } catch {}
    const every = minutes * 60_000;
    let next = start + Math.ceil((Date.now() - start + 1) / every) * every;
    const t = setInterval(() => {
      if (Date.now() < next) return;
      next += every;
      const played = Math.round((Date.now() - start) / 60_000);
      setShow({ played, loss: null });
      realityTodayAction().then((r) => setShow((s) => (s ? { ...s, loss: r.loss } : s)), () => {});
    }, 15_000);
    return () => clearInterval(t);
  }, [minutes]);
  if (!show) return null;
  const h = Math.floor(show.played / 60), m = show.played % 60;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="rc-title" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
      <div className="flex w-full max-w-sm flex-col gap-3 rounded-2xl bg-card p-6 text-ink shadow-float">
        <h2 id="rc-title" className="m-0 text-lg font-extrabold">⏰ Reality check</h2>
        <p className="m-0 text-sm text-body">
          You&apos;ve been playing for <strong>{h ? `${h} h ${m} min` : `${m} minutes`}</strong>.
        </p>
        <p className="m-0 text-sm text-body">
          Today so far:{" "}
          {show.loss === null ? (
            "…"
          ) : show.loss > 0 ? (
            <strong className="text-danger">down {naira(show.loss)}</strong>
          ) : show.loss < 0 ? (
            <strong className="text-success">up {naira(show.loss)}</strong>
          ) : (
            <strong>even</strong>
          )}{" "}
          on bets and games.
        </p>
        <div className="flex flex-col gap-2 pt-1">
          <button type="button" onClick={() => setShow(null)} className="h-11 rounded-lg bg-orange font-bold text-white">
            Keep playing
          </button>
          <Link href="/dashboard/limits" onClick={() => setShow(null)} className="grid h-11 place-items-center rounded-lg border border-line font-bold no-underline">
            Set limits or take a break
          </Link>
          <form action={signOut}>
            <button type="submit" className="h-11 w-full rounded-lg text-sm font-semibold text-muted hover:text-ink">
              Log out
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
