"use client";

import { createElement, useEffect, useState } from "react";
import Link from "next/link";
import type { IconType } from "react-icons";
import { FaChevronLeft, FaChevronRight, FaTrophy } from "react-icons/fa6";
import { GiBoxingGlove } from "react-icons/gi";
import { MdSportsBasketball, MdSportsFootball, MdSportsHockey, MdSportsMma, MdSportsSoccer, MdSportsTennis } from "react-icons/md";
import { cn } from "@/components/ui/cn";
import { formatOdds, outcomesOf, SPORTS } from "@/lib/betting";
import type { SportsFixture } from "@/components/dashboard/Sportsbook";
import { Flag, TeamMark, type TeamLook } from "@/components/TeamMark";

export const SPORT_ICON: Record<string, IconType> = {
  Football: MdSportsSoccer,
  Basketball: MdSportsBasketball,
  Tennis: MdSportsTennis,
  "Ice Hockey": MdSportsHockey,
  "American Football": MdSportsFootball,
  MMA: MdSportsMma,
  Boxing: GiBoxingGlove,
};
export const sportIcon = (sport: string): IconType => SPORT_ICON[sport] ?? FaTrophy;

/** The row of sports with how many matches each has; "" is every sport, "live" only matches being played. */
export function SportRail({ fixtures, value, onChange }: { fixtures: SportsFixture[]; value: string; onChange: (v: string) => void }) {
  const counts = new Map<string, number>();
  for (const f of fixtures) counts.set(f.sport, (counts.get(f.sport) ?? 0) + 1);
  const live = fixtures.filter((f) => f.live).length;
  const known = SPORTS.filter((s) => counts.has(s)) as string[];
  const others = [...counts.keys()].filter((s) => !known.includes(s)).sort();
  const items: [string, string, IconType | null, number][] = [
    ["", "All", FaTrophy, fixtures.length],
    ...(live ? ([["live", "Live", null, live]] as [string, string, null, number][]) : []),
    ...[...known, ...others].map((s) => [s, s, sportIcon(s), counts.get(s)!] as [string, string, IconType, number]),
  ];
  return (
    <nav aria-label="Sports" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {items.map(([key, label, Icon, n]) => {
        const on = value === key;
        return (
          <button
            key={key || "all"}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(key)}
            className={cn(
              "flex min-w-[72px] flex-none flex-col items-center gap-1 rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-colors",
              on ? "border-orange bg-orange text-white" : "border-line bg-card text-body hover:border-orange hover:text-ink",
            )}
          >
            {Icon ? <Icon className="size-5" aria-hidden /> : <span className="grid size-5 place-items-center"><span className="size-2.5 animate-pulse rounded-full bg-danger" aria-hidden /></span>}
            <span className="whitespace-nowrap">{label}</span>
            <span className={cn("rounded-full px-1.5 text-[10px] tabular-nums", on ? "bg-white/20" : "bg-field text-muted")}>{n}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** "Starts in 2h 14m 05s", ticking every second (empty until the page is running in the browser). */
function Countdown({ at }: { at: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  if (now === null) return <span className="tabular-nums">&nbsp;</span>;
  const ms = Date.parse(at) - now;
  if (!Number.isFinite(ms) || ms <= 0) return <span>Starting now</span>;
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return <span className="tabular-nums">Starts in {d > 0 ? `${d}d ${h}h ${pad(m)}m` : `${pad(h)}:${pad(m)}:${pad(s % 60)}`}</span>;
}

const HUES = [210, 0, 140, 270, 30, 180, 330, 95];
function Badge({ name, look }: { name: string; look?: TeamLook }) {
  if (look?.flag || look?.kit)
    return (
      <span className="grid size-12 flex-none place-items-center rounded-full bg-white/10 ring-2 ring-white/15 sm:size-14" aria-hidden>
        <TeamMark look={look} size={34} />
      </span>
    );
  const hue = HUES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  return (
    <span className="grid size-12 flex-none place-items-center rounded-full text-base font-extrabold text-white ring-2 ring-white/15 sm:size-14" style={{ background: `hsl(${hue} 65% 42%)` }} aria-hidden>
      {initials}
    </span>
  );
}

/** The main winner market of a match: 1X2 for football, otherwise the moneyline. */
export function mainMarket(f: SportsFixture): string | null {
  for (const m of ["1x2", "ml"]) if (Object.keys(f.prices).some((k) => k.startsWith(`${m}:`))) return m;
  return null;
}

/**
 * The featured match: league, countdown (or live score), both teams, and each result's chance as the bookmaker odds put it
 * (the margin taken out, so they add up to 100%). Arrows step through the next matches.
 */
export function MatchHeader({
  fixture: f, picked, onPick, onPrev, onNext, position, linkStats,
}: {
  fixture: SportsFixture; picked?: string; onPick: (key: string) => void; onPrev: () => void; onNext: () => void; position: string; linkStats: boolean;
}) {
  const market = mainMarket(f);
  const outs = market ? outcomesOf(market, f.sport).filter((o) => f.prices[`${market}:${o.key}`]) : [];
  const inv = outs.map((o) => 100 / f.prices[`${market}:${o.key}`]!.odds);
  const sum = inv.reduce((a, b) => a + b, 0);
  const pct = inv.map((v) => (sum ? Math.round((v / sum) * 100) : 0));
  const colour = ["bg-orange", "bg-muted", "bg-blue"];
  // Two-way sports name the side ("Lakers 1.85"), football keeps 1 / X / 2.
  const name = (key: string, label: string) => (market === "ml" ? (key === "home" ? f.home : key === "away" ? f.away : label) : label);
  return (
    <section aria-label={`${f.home} v ${f.away}`} className="overflow-hidden rounded-xl border border-line bg-[linear-gradient(135deg,#123866_0%,#0c2342_60%,#0a1d38_100%)] text-ink shadow-card">
      <div className="flex items-center justify-between gap-2 border-b border-line-soft px-3 py-2 text-xs text-muted sm:px-4">
        <span className="flex min-w-0 items-center gap-1.5 truncate font-semibold">
          {f.look?.league ? <Flag code={f.look.league} height={12} /> : createElement(sportIcon(f.sport), { className: "size-4 flex-none", "aria-hidden": true })}
          <span className="truncate">{f.sport} · {f.league}</span>
        </span>
        <span className="flex flex-none items-center gap-1">
          <span className="mr-1 tabular-nums">{position}</span>
          <button type="button" onClick={onPrev} aria-label="Previous match" className="grid size-7 place-items-center rounded-md border border-line hover:border-orange hover:text-ink">
            <FaChevronLeft aria-hidden className="size-3" />
          </button>
          <button type="button" onClick={onNext} aria-label="Next match" className="grid size-7 place-items-center rounded-md border border-line hover:border-orange hover:text-ink">
            <FaChevronRight aria-hidden className="size-3" />
          </button>
        </span>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-4 sm:px-6">
        <div className="flex min-w-0 flex-col items-center gap-2 text-center">
          <Badge name={f.home} look={f.look?.home} />
          <span className="line-clamp-2 text-sm font-bold sm:text-base">{f.home}</span>
        </div>
        <div className="flex flex-col items-center gap-1 text-center">
          {f.live ? (
            <>
              <span className="inline-flex items-center gap-1 rounded-full bg-danger px-2 py-0.5 text-[11px] font-bold text-white">
                <span className="size-1.5 animate-pulse rounded-full bg-white" aria-hidden /> LIVE
              </span>
              <span className="text-2xl font-extrabold tabular-nums sm:text-3xl">{f.score ?? "–"}</span>
            </>
          ) : (
            <>
              <span className="text-xl font-extrabold text-muted sm:text-2xl">VS</span>
              <span className="text-[11px] text-muted">{f.kickoff}</span>
              <span className="rounded-full bg-field px-2 py-0.5 text-[11px] font-semibold text-orange">{f.startsAt ? <Countdown at={f.startsAt} /> : f.kickoff}</span>
            </>
          )}
        </div>
        <div className="flex min-w-0 flex-col items-center gap-2 text-center">
          <Badge name={f.away} look={f.look?.away} />
          <span className="line-clamp-2 text-sm font-bold sm:text-base">{f.away}</span>
        </div>
      </div>
      {outs.length > 0 && (
        <div className="flex flex-col gap-3 px-3 pb-4 sm:px-6">
          <div className="flex flex-col gap-1">
            <div className="flex h-2 overflow-hidden rounded-full bg-field" aria-hidden>
              {pct.map((p, i) => (
                <span key={outs[i]!.key} className={colour[i % 3]} style={{ width: `${p}%` }} />
              ))}
            </div>
            <div className="flex justify-between gap-2 text-[11px] text-muted">
              {outs.map((o, i) => (
                <span key={o.key}>
                  {name(o.key, o.label)} <strong className="text-ink tabular-nums">{pct[i]}%</strong>
                </span>
              ))}
            </div>
          </div>
          <div className={cn("grid gap-2", outs.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
            {outs.map((o) => {
              const key = `${market}:${o.key}`;
              const price = f.prices[key]!;
              const on = picked === key;
              return (
                <button
                  key={o.key}
                  type="button"
                  aria-pressed={on}
                  disabled={price.status !== "open"}
                  onClick={() => onPick(key)}
                  className={cn("flex h-12 items-center justify-between gap-2 rounded-lg border px-3 text-sm disabled:opacity-40", on ? "border-orange bg-orange text-white" : "border-line bg-field hover:border-orange")}
                >
                  <span className={cn("truncate", on ? "text-white/85" : "text-muted")}>{name(o.key, o.label)}</span>
                  <strong className="tabular-nums">{formatOdds(price.odds)}</strong>
                </button>
              );
            })}
          </div>
          <span className="flex justify-between gap-2 text-[10px] text-muted">
            <span>Chances from the bookmaker odds, margin removed.</span>
            {linkStats && (
              <Link href={`/dashboard/match/${f.id}`} prefetch={false} className="font-semibold">
                Stats & all markets
              </Link>
            )}
          </span>
        </div>
      )}
    </section>
  );
}
