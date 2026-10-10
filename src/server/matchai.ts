/**
 * "Ask the AI about this match" on the public match pages. Visitors ask a short question; the AI answers from this match's own
 * numbers only (the model's chances, expected goals, likely scores and the odds), never invented news, and never promises a result.
 * Limits: PER_HOUR questions per visitor (hashed IP, never stored raw) and PER_DAY for the whole site. Off with the "Ask Wealthora"
 * or "ALL AI" switches in Game controls.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { createHash } from "node:crypto";
import { create, newId, nowIso, tableName } from "./appwrite.ts";
import { aiAnswer } from "./assistant.ts";
import { aiOff } from "./gamecontrols.ts";
import { publicMatch } from "./matchpages.ts";
import { sql } from "./sql.ts";

export const PER_HOUR = 5;
const PER_DAY = 400;
export type MatchAiResult = { ok: true; answer: string } | { ok: false; error: string };

export async function askAboutMatch(fixtureId: string, question: string, ip: string): Promise<MatchAiResult> {
  if (await aiOff("assistant")) return { ok: false, error: "The AI is taking a break. Please try again later." };
  const q = question.trim().replace(/\s+/g, " ").slice(0, 200);
  if (q.length < 3) return { ok: false, error: "Type a question about the match." };
  const r = await publicMatch(fixtureId);
  if (!r) return { ok: false, error: "That match wasn't found." };
  const who = createHash("sha256").update(`${ip}|wealthora-match-ai`).digest("hex").slice(0, 32);
  const lim = await sql<{ hour: number; day: number }>(
    `SELECT COUNT(*) FILTER (WHERE who = $1 AND created_at > $2)::int AS hour, COUNT(*) FILTER (WHERE created_at > $3)::int AS day FROM ${tableName("match_asks")} WHERE created_at > $3`,
    [who, new Date(Date.now() - 3_600_000).toISOString(), new Date(Date.now() - 86_400_000).toISOString()],
  );
  if (Number(lim.rows[0]?.hour ?? 0) >= PER_HOUR) return { ok: false, error: `You've asked ${PER_HOUR} questions this hour. Create a free account to ask Wealthora AI more.` };
  if (Number(lim.rows[0]?.day ?? 0) >= PER_DAY) return { ok: false, error: "The AI has answered a lot of questions today. Please come back tomorrow." };

  const { match: m, chances: c, odds } = r;
  const facts = {
    match: `${m.home} vs ${m.away}`, league: m.league, kickoff: m.startsAt, status: m.score ? `finished ${m.score}` : m.live ? `live ${m.live.home}-${m.live.away}` : "not started",
    model: c ? {
      homeWin: `${Math.round(c.home * 100)}%`, draw: `${Math.round(c.draw * 100)}%`, awayWin: `${Math.round(c.away * 100)}%`, over25Goals: `${Math.round(c.over25 * 100)}%`,
      bothTeamsScore: `${Math.round(c.btts * 100)}%`, expectedGoals: `${c.xgHome.toFixed(1)}-${c.xgAway.toFixed(1)}`, likelyScores: c.likely,
    } : "no odds yet",
    odds: odds["1x2:home"] ? { home: odds["1x2:home"]! / 100, draw: odds["1x2:draw"]! / 100, away: odds["1x2:away"]! / 100 } : null,
  };
  const system =
    "You are Wealthora AI, answering a football fan's question about ONE match on a Nigerian sports site. Use ONLY the facts given " +
    "(the model's chances, expected goals, likely scores, odds, status). Never invent form, injuries, line-ups, news or head-to-head. " +
    "If the facts can't answer it, say so briefly and share what the numbers do say. Never say sure, guaranteed, banker or lock; " +
    "say it is a prediction. Max 70 words, friendly. Reply in the language the question is written in (English, Pidgin, Yoruba, Hausa or Igbo). " +
    'Reply as JSON: {"answer": "..."}';
  const text = await aiAnswer(system, JSON.stringify({ facts, question: q })).catch(() => null);
  let answer = "";
  try {
    answer = String((JSON.parse(text!.slice(text!.indexOf("{"), text!.lastIndexOf("}") + 1)) as { answer?: unknown }).answer ?? "");
  } catch {
    answer = text && !text.trim().startsWith("{") ? text.trim() : "";
  }
  answer = answer.replace(/\b(sure win|guaranteed|banker|lock)\b/gi, "likely").slice(0, 600);
  if (!answer) return { ok: false, error: "The AI couldn't answer just now. Please try again in a minute." };
  await create("match_asks", newId(), { who, fixture_id: fixtureId, question: q, answer, created_at: nowIso() }).catch(() => {});
  return { ok: true, answer };
}
