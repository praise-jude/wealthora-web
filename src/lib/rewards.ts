/**
 * Read & Earn settings. Members earn POINTS for reading admin-posted articles; each point is worth POINT_VALUE_NGN naira (default 10, so 8 points = ₦80),
 * credited to the Reward wallet straight away. Change the defaults with environment variables.
 */
const num = (v: string | undefined, d: number) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);

/** Naira value of one point. */
export const POINT_VALUE_NGN = num(process.env.READ_POINT_VALUE_NGN, 10);
/** Points a new article earns unless the admin sets another amount. */
export const DEFAULT_POINTS = num(process.env.READ_DEFAULT_POINTS, 8);
/** Most articles a member can earn from in one day (Africa/Lagos). */
export const DAILY_LIMIT = num(process.env.READ_DAILY_LIMIT, 10);

export const pointsToNgn = (points: number) => points * POINT_VALUE_NGN;
export const formatPoints = (points: number) => `${points.toLocaleString("en-US")} point${points === 1 ? "" : "s"}`;

/** Reading time we require before a reward can be claimed: 60% of normal reading speed, between 15 and 120 seconds. */
export function minSecondsFor(words: number): number {
  return Math.min(120, Math.max(15, Math.round(((words / 230) * 60) * 0.6)));
}

export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
