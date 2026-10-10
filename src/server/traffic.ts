/**
 * Visitors and app installs, for the Admin Centre. Privacy first: a visitor is a random id the browser keeps (no IP address, no
 * cookie shared with anyone), plus the page, the referring site's name, the country/city from the host and the kind of device.
 * Admins and bots are never counted.
 *  - site_visits: one row per browser session (the page beacon fires once per session).
 *  - app_installs: one row per device that installed the app (the browser's "installed" event, or the first time the site is
 *    opened as an app: home-screen / Play Store). Fixed id per device, so a device counts once.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, get, isConflict, newId, nowIso, tableName } from "./appwrite.ts";
import { sql } from "./sql.ts";

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|monitor|curl|wget|python|axios|node-fetch/i;
export const isBot = (ua: string) => !ua || BOT.test(ua);
const device = (ua: string) => (/iPhone|iPad|iPod/i.test(ua) ? "ios" : /Android/i.test(ua) ? "android" : /Mobile/i.test(ua) ? "mobile" : "desktop");
const cleanId = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_-]{8,40}$/.test(v) ? v : null);

export type VisitIn = { visitor: unknown; path: string; referrer: string; country: string; city: string; ua: string; app: boolean; userId: string | null };

export async function recordVisit(v: VisitIn): Promise<void> {
  const visitor = cleanId(v.visitor);
  if (!visitor || isBot(v.ua)) return;
  await create("site_visits", newId(), {
    visitor, path: v.path.slice(0, 120) || "/", referrer: v.referrer.slice(0, 80) || null, country: v.country.slice(0, 4) || null, city: v.city.slice(0, 60) || null,
    device: device(v.ua), app: v.app, user_id: v.userId, created_at: nowIso(),
  });
}

/** Count an install once per device. Returns true if it was new. */
export async function recordInstall(visitorRaw: unknown, ua: string, how: "prompt" | "opened", userId: string | null): Promise<boolean> {
  const visitor = cleanId(visitorRaw);
  if (!visitor || isBot(ua)) return false;
  const id = `ai${visitor}`.slice(0, 80);
  if (await get("app_installs", id)) return false;
  try {
    await create("app_installs", id, { visitor, platform: device(ua), how, user_id: userId, created_at: nowIso() });
    return true;
  } catch (e) {
    if (isConflict(e)) return false;
    throw e;
  }
}

export type Traffic = {
  visitors: { today: number; week: number; month: number };
  visits: { today: number; week: number; month: number };
  installs: { total: number; week: number; android: number; ios: number; desktop: number };
  appOpensToday: number;
  apkDownloads: { total: number; week: number };
  daily: { day: string; visitors: number; installs: number }[];
  topPages: { path: string; n: number }[];
  topReferrers: { site: string; n: number }[];
  topPlaces: { place: string; n: number }[];
  devices: { device: string; n: number }[];
};

/** Numbers for the admin traffic card. Days are Lagos days. */
export async function trafficReport(now = Date.now()): Promise<Traffic> {
  const T = tableName;
  const dayStart = Date.parse(`${new Date(now + 3_600_000).toISOString().slice(0, 10)}T00:00:00+01:00`);
  const iso = (ms: number) => new Date(ms).toISOString();
  const today = iso(dayStart), week = iso(dayStart - 6 * 86_400_000), month = iso(dayStart - 29 * 86_400_000);
  const [v, ins, daily, pages, refs, places, devs, opens] = await Promise.all([
    sql<{ vt: number; vw: number; vm: number; st: number; sw: number; sm: number }>(
      `SELECT COUNT(DISTINCT visitor) FILTER (WHERE created_at >= $1)::int AS vt, COUNT(DISTINCT visitor) FILTER (WHERE created_at >= $2)::int AS vw,
              COUNT(DISTINCT visitor)::int AS vm, COUNT(*) FILTER (WHERE created_at >= $1)::int AS st, COUNT(*) FILTER (WHERE created_at >= $2)::int AS sw, COUNT(*)::int AS sm
         FROM ${T("site_visits")} WHERE created_at >= $3 AND path <> '/download/apk'`,
      [today, week, month],
    ),
    sql<{ total: number; week: number; android: number; ios: number; desktop: number }>(
      `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE created_at >= $1)::int AS week, COUNT(*) FILTER (WHERE platform = 'android')::int AS android,
              COUNT(*) FILTER (WHERE platform = 'ios')::int AS ios, COUNT(*) FILTER (WHERE platform NOT IN ('android', 'ios'))::int AS desktop FROM ${T("app_installs")}`,
      [week],
    ),
    sql<{ day: string; visitors: number; installs: number }>(
      `SELECT d.day, COALESCE(v.n, 0)::int AS visitors, COALESCE(i.n, 0)::int AS installs FROM
         (SELECT to_char(g::date, 'YYYY-MM-DD') AS day FROM generate_series(($1::timestamptz + interval '1 hour')::date, ($2::timestamptz + interval '1 hour')::date, interval '1 day') g) d
         LEFT JOIN (SELECT to_char((created_at::timestamptz + interval '1 hour')::date, 'YYYY-MM-DD') AS day, COUNT(DISTINCT visitor) AS n FROM ${T("site_visits")} WHERE created_at >= $1 GROUP BY 1) v ON v.day = d.day
         LEFT JOIN (SELECT to_char((created_at::timestamptz + interval '1 hour')::date, 'YYYY-MM-DD') AS day, COUNT(*) AS n FROM ${T("app_installs")} WHERE created_at >= $1 GROUP BY 1) i ON i.day = d.day
        ORDER BY d.day`,
      [iso(dayStart - 13 * 86_400_000), iso(now)],
    ),
    sql<{ path: string; n: number }>(`SELECT split_part(path, '?', 1) AS path, COUNT(*)::int AS n FROM ${T("site_visits")} WHERE created_at >= $1 GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, [week]),
    sql<{ site: string; n: number }>(`SELECT referrer AS site, COUNT(*)::int AS n FROM ${T("site_visits")} WHERE created_at >= $1 AND referrer IS NOT NULL AND referrer NOT LIKE '%wealthorabet%' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, [week]),
    sql<{ place: string; n: number }>(`SELECT COALESCE(NULLIF(city, '') || ', ', '') || COALESCE(country, '?') AS place, COUNT(DISTINCT visitor)::int AS n FROM ${T("site_visits")} WHERE created_at >= $1 GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, [week]),
    sql<{ device: string; n: number }>(`SELECT device, COUNT(DISTINCT visitor)::int AS n FROM ${T("site_visits")} WHERE created_at >= $1 GROUP BY 1 ORDER BY 2 DESC`, [week]),
    sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${T("site_visits")} WHERE app AND created_at >= $1`, [today]),
  ]);
  const apk = await sql<{ total: number; week: number }>(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE created_at >= $1)::int AS week FROM ${T("site_visits")} WHERE path = '/download/apk'`, [week]);
  const a = v.rows[0]!, b = ins.rows[0]!;
  return {
    visitors: { today: a.vt, week: a.vw, month: a.vm }, visits: { today: a.st, week: a.sw, month: a.sm },
    installs: { total: b.total, week: b.week, android: b.android, ios: b.ios, desktop: b.desktop }, appOpensToday: Number(opens.rows[0]?.n ?? 0),
    apkDownloads: { total: Number(apk.rows[0]?.total ?? 0), week: Number(apk.rows[0]?.week ?? 0) },
    daily: daily.rows.map((r) => ({ day: r.day, visitors: Number(r.visitors), installs: Number(r.installs) })),
    topPages: pages.rows, topReferrers: refs.rows, topPlaces: places.rows, devices: devs.rows,
  };
}
