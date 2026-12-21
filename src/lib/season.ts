/**
 * The festive greeting's dates: shown from 15 December and gone from 15 January, every year (Lagos date).
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
export const SEASON_START = { month: 12, day: 15 };
/** The first day the greeting is gone. */
export const SEASON_END = { month: 1, day: 15 };

/** Is this (month, day) inside the season? 15 December to 14 January. */
export function inSeason(month: number, day: number): boolean {
  return (month === SEASON_START.month && day >= SEASON_START.day) || (month === SEASON_END.month && day < SEASON_END.day);
}

/** Today's Lagos day, month and year. */
export function lagosToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "numeric", year: "numeric" }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { day: get("day"), month: get("month"), year: get("year") };
}

/** A key for this season, "" outside it. The January days belong to the season that began the December before. */
export function seasonKey(now = new Date()): string {
  const t = lagosToday(now);
  return inSeason(t.month, t.day) ? `season-greeting-${t.month === 1 ? t.year - 1 : t.year}` : "";
}
