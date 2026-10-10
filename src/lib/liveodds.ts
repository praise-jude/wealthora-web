/**
 * Live (in-play) odds from the score and the clock.
 *
 * Before kick-off the match's expected goals come from its prices (lib/builder.ts fitGoals). During the match the goals still to
 * come follow Poisson distributions with those rates scaled to the time left (plus a little stoppage time), added to the
 * current score; that gives the chance of every final outcome. Prices carry LIVE_MARGIN, and an outcome that is almost decided
 * (chance under 3%, or a price under 1.05) is suspended rather than priced.
 *
 * Plain TypeScript, no imports from the server: runs anywhere and is easy to test.
 */
export const LIVE_MARGIN = 0.07;
const MIN_P = 0.03, MAX_P = 0.96;

/** The match minute from kick-off time: real minutes, with 15 minutes of half-time taken off after the 47th. "HT" when paused. */
export function matchMinute(startsAt: string, now = Date.now(), paused = false): { minute: number; note: string } {
  const real = Math.max(0, (now - Date.parse(startsAt)) / 60_000);
  if (paused || (real > 47 && real < 62)) return { minute: 45, note: "HT" };
  const minute = Math.min(90, Math.floor(real <= 47 ? real : real - 15));
  return { minute, note: minute >= 90 ? "90'+" : `${Math.max(1, minute)}'` };
}

const pois = (k: number, l: number) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };

/** Chance of each final outcome given expected goals for the whole match, the minute and the score. */
export function liveChances(pre: { lh: number; la: number }, minute: number, score: { home: number; away: number }) {
  // Time left as a share of the match (stoppage time adds about 3 minutes per half that is still to play).
  const left = Math.max(0, 90 - minute) + (minute < 45 ? 6 : minute < 90 ? 3 : 1.5);
  const rh = (pre.lh * left) / 96, ra = (pre.la * left) / 96;
  let home = 0, draw = 0, away = 0, btts = 0;
  const over: Record<string, number> = { "15": 0, "25": 0, "35": 0 };
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
    const p = pois(i, rh) * pois(j, ra);
    const h = score.home + i, a = score.away + j;
    if (h > a) home += p; else if (h === a) draw += p; else away += p;
    if (h > 0 && a > 0) btts += p;
    for (const k of ["15", "25", "35"]) if (h + a > Number(k) / 10) over[k]! += p;
  }
  const t = home + draw + away;
  return { home: home / t, draw: draw / t, away: away / t, btts: btts / t, over15: over["15"]! / t, over25: over["25"]! / t, over35: over["35"]! / t };
}

/** Live prices (x100) for the markets we can price, by "market:outcome"; null = suspend that outcome. */
export function livePrices(pre: { lh: number; la: number }, minute: number, score: { home: number; away: number }, margin = LIVE_MARGIN): Record<string, number | null> {
  const c = liveChances(pre, minute, score);
  // Prices under 1.05 aren't worth offering (and an outcome that likely is nearly decided): suspended instead.
  const price = (p: number) => { if (p < MIN_P || p > MAX_P) return null; const o = Math.floor(100 / (p * (1 + margin))); return o < 105 ? null : o; };
  return {
    "1x2:home": price(c.home), "1x2:draw": price(c.draw), "1x2:away": price(c.away),
    "dc:1x": price(c.home + c.draw), "dc:12": price(c.home + c.away), "dc:x2": price(c.draw + c.away),
    "ou15:over": price(c.over15), "ou15:under": price(1 - c.over15),
    "ou25:over": price(c.over25), "ou25:under": price(1 - c.over25),
    "ou35:over": price(c.over35), "ou35:under": price(1 - c.over35),
    "btts:yes": price(c.btts), "btts:no": price(1 - c.btts),
  };
}
