import "server-only";
import { create, get, nowIso } from "./appwrite";
import { aiAnswer } from "./assistant";
import { matchPreview, publicMatch, publicMatches } from "./matchpages";

/**
 * AI Match Previews API. The short preview is written from the model's own numbers (preview.ts: never invents form or news). The
 * article is a longer AI write-up built ONLY from those numbers, cached per match and length so each costs one AI call ever.
 */
const pc = (x: number) => `${Math.round(x * 100)}%`;

export async function upcomingPreviews(limit = 40) {
  const now = Date.now();
  const ms = (await publicMatches(now, 0, 2)).filter((m) => Date.parse(m.startsAt) > now && m.status === "open").slice(0, limit);
  const out = [];
  for (const m of ms) {
    const p = await matchPreview(m.id).catch(() => null);
    if (!p) continue;
    out.push({ id: m.id, league: m.league, home: m.home, away: m.away, kickoff: m.startsAt, preview: p.paragraphs.join(" "), facts: p.facts });
  }
  return out;
}

export async function onePreview(id: string) {
  const [pm, p] = await Promise.all([publicMatch(id).catch(() => null), matchPreview(id).catch(() => null)]);
  if (!pm || !p) return null;
  return { id, league: pm.match.league, home: pm.match.home, away: pm.match.away, kickoff: pm.match.startsAt, preview: p.paragraphs.join(" "), paragraphs: p.paragraphs, facts: p.facts };
}

/** A 150–600-word article for one match (cached). Null when the match has no preview or no AI answers. */
export async function previewArticle(id: string, words: number): Promise<{ title: string; article: string; cached: boolean } | null> {
  const w = [150, 300, 450, 600].reduce((best, x) => (Math.abs(x - words) < Math.abs(best - words) ? x : best), 300);
  const key = `art${id}x${w}`.slice(0, 80);
  const hit = await get<{ value: string }>("settings", key).catch(() => null);
  if (hit) {
    try {
      return { ...(JSON.parse(hit.value) as { title: string; article: string }), cached: true };
    } catch {
      // fall through and rewrite
    }
  }
  const p = await onePreview(id);
  if (!p) return null;
  const f = p.facts;
  const facts = [
    `Match: ${p.home} v ${p.away} (${p.league}), kick-off ${new Date(p.kickoff).toUTCString()}.`,
    `Chances: ${p.home} win ${pc(f.result.home)}, draw ${pc(f.result.draw)}, ${p.away} win ${pc(f.result.away)}.`,
    `Expected goals: ${p.home} ${f.xgHome.toFixed(1)}, ${p.away} ${f.xgAway.toFixed(1)}. Over 2.5 goals ${pc(f.totals.over25)}, both teams to score ${pc(f.btts.yes)}.`,
    `Likeliest scores: ${f.likelyScores.map((s) => `${s.score} (${pc(s.chance)})`).join(", ")}.`,
    `Confidence in the team ratings: ${f.confidenceLabel}.${f.congested ? " One side is on a short turnaround." : ""}`,
  ].join("\n");
  const system = `You write football match previews for a Nigerian sports website. Use ONLY the numbers given. Do not mention injuries, suspensions, line-ups, form runs, managers or news: you don't have them. Never promise a result; speak of chances and predictions. Plain, lively English. End with one line: "18+ · predictions, not guarantees." Return JSON {"title": "...", "article": "..."} where article is about ${w} words in short paragraphs separated by blank lines.`;
  const raw = await aiAnswer(system, facts).catch(() => null);
  if (!raw) return null;
  let parsed: { title?: string; article?: string } = {};
  try {
    parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as typeof parsed;
  } catch {
    parsed = { title: `${p.home} v ${p.away} preview`, article: raw };
  }
  const result = { title: String(parsed.title ?? `${p.home} v ${p.away} preview`).slice(0, 140), article: String(parsed.article ?? "").slice(0, 6000) };
  if (!result.article) return null;
  // settings.value holds up to 4,000 characters: cache only what fits (longer articles are just rewritten next time).
  const value = JSON.stringify(result);
  if (value.length <= 4000) await create("settings", key, { value, updated_by: null, updated_at: nowIso() }).catch(() => {});
  return { ...result, cached: false };
}
