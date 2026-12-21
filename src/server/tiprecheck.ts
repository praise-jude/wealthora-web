/**
 * Pre-kick-off re-check of the AI tips. About an hour before each tip's match (15 to 90 minutes before kick-off, when line-ups and
 * late news are in the market), the latest odds are read again (The Odds API, the same sharp-weighted consensus as the feed) and
 * the tip's chance is worked out afresh. If it has fallen below the line it was picked on (Pro: the current Pro line; free: 65%; never above the chance it was made at),
 * by more than 2 points, the tip is withdrawn before kick-off: marked "withdrawn" (never counted as won or lost), and the channel
 * it was posted in is told openly not to bet it. A tip is checked once.
 *
 * Credits: one odds call per league, kept for 3 hours for that league's later tips; Pro tips first. It stops for the month when
 * fewer than 10 credits per remaining day would be left, so the rest of the site always has odds; the tips then stand as made.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { listAll, nowIso, Q, update } from "./appwrite.ts";
import { consensus, FREE_LEAGUES, freeFeedState, oddsFor, oddsLeagues, sameTeam } from "./freefeed.ts";
import { fitGoals, jointChance } from "../lib/builder.ts";
import { tipGuard } from "./aitips.ts";
import { proChatTargets } from "./prochannel.ts";
import { sendTelegram } from "./telegram.ts";

type TipRow = { fixture_id: string; match: string; league: string; starts_at: string; market: string; outcome: string; label: string; chance: number; result: string; pro: boolean | null; rechecked_at: string | null };
const FREE_LINE = 0.65, TOLERANCE = 0.02, PER_DAY_RESERVE = 10;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Each league's latest odds, kept 3 hours, so one call serves all of that league's tips that afternoon. */
const oddsCache = new Map<string, { at: number; res: Awaited<ReturnType<typeof oddsFor>> }>();
const daysLeft = (t: number) => { const d = new Date(t); return Math.max(1, Math.ceil((Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - t) / 86_400_000)); };

/** One check round. Returns what happened, e.g. "3 checked · 1 withdrawn". */
export async function recheckTips(now = Date.now()): Promise<string> {
  if (!process.env.ODDS_API_KEY) return "no odds key";
  const due = (await listAll<TipRow>("ai_tips", [
    Q.equal("result", "pending"), Q.gt("starts_at", new Date(now + 15 * 60_000).toISOString()), Q.lt("starts_at", new Date(now + 90 * 60_000).toISOString()), Q.limit(100),
  ])).filter((t) => !t.rechecked_at).sort((a, b) => Number(Boolean(b.pro)) - Number(Boolean(a.pro)));
  if (!due.length) return "nothing due";
  const guard = await tipGuard();
  const extra = await oddsLeagues().catch(() => []);
  const sportOf = (league: string) => FREE_LEAGUES.find((l) => l.name === league)?.odds ?? extra.find((l) => l.name === league)?.odds ?? null;
  let credits = (await freeFeedState().catch(() => null))?.credits ?? null;
  let checked = 0, withdrawn = 0, skipped = 0;
  for (const t of due) {
    const sport = sportOf(t.league);
    if (!sport) {
      await update("ai_tips", t.$id, { rechecked_at: nowIso() });
      continue;
    }
    // Keep enough credits for the rest of the month (only a fresh call costs any; a league's odds are kept 3 hours).
    const hit = oddsCache.get(sport);
    let res = hit && now - hit.at < 3 * 3_600_000 ? hit.res : null;
    if (!res) {
      if (credits !== null && credits < PER_DAY_RESERVE * daysLeft(now)) { skipped++; continue; }
      res = await oddsFor(sport).catch(() => null);
      if (!res) { skipped++; continue; }
      oddsCache.set(sport, { at: now, res });
      if (res.credits !== null) credits = res.credits;
    }
    const ko = Date.parse(t.starts_at);
    const [home = "", away = ""] = t.match.split(" v ");
    const e = res.events.find((x) => Math.abs(Date.parse(x.commence_time) - ko) < 3 * 3_600_000 && sameTeam(x.home_team, home) >= 0.5 && sameTeam(x.away_team, away) >= 0.5);
    const odds = e ? consensus(e) : null;
    let fresh: number | null = null;
    if (odds?.["1x2:home"] && odds["1x2:draw"] && odds["1x2:away"]) {
      const ou = odds["ou25:over"] && odds["ou25:under"] ? { over: odds["ou25:over"], under: odds["ou25:under"] } : null;
      fresh = jointChance([{ market: t.market, outcome: t.outcome }], fitGoals({ home: odds["1x2:home"], draw: odds["1x2:draw"], away: odds["1x2:away"] }, ou));
    }
    checked++;
    // The line the tip was picked on: a tip made under an older, lower rule is judged by that rule, not withdrawn retroactively.
    const line = Math.min(t.pro ? guard.proLine : FREE_LINE, t.chance / 1000);
    if (fresh !== null && fresh < line - TOLERANCE) {
      withdrawn++;
      await update("ai_tips", t.$id, { rechecked_at: nowIso(), recheck_chance: Math.round(fresh * 1000), result: "withdrawn", settled_at: nowIso() });
      const msg = [
        `⚠️ <b>Tip withdrawn before kick-off</b>`,
        `${esc(t.match)}: <b>${esc(t.label)}</b>`,
        `The latest odds give it ${Math.round(fresh * 100)}% (it was ${Math.round(t.chance / 10)}% this morning), below our ${Math.round(line * 100)}% line, usually because of late team news. Please don't bet it. It won't count in our record.`,
      ].join("\n");
      if (t.pro) for (const id of await proChatTargets().catch(() => [])) if (await sendTelegram(id, msg)) break;
      const free = process.env.TELEGRAM_TIPS_CHAT?.trim();
      if (!t.pro && free) await sendTelegram(free, msg).catch(() => false);
    } else {
      await update("ai_tips", t.$id, { rechecked_at: nowIso(), recheck_chance: fresh === null ? null : Math.round(fresh * 1000) });
    }
  }
  return `${checked} checked · ${withdrawn} withdrawn${skipped ? ` · ${skipped} left as made (odds credits kept for the month)` : ""}`;
}
