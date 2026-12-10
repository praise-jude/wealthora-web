import "server-only";
import { minSecondsFor, wordCount } from "@/lib/rewards";
import { get, isConflict, nowIso, op, transact } from "./appwrite";
import { auditOp } from "./audit";
import { aiAnswer } from "./assistant";
import { todayKey } from "./queries/articles";
import { getSettings } from "./settings";

/**
 * Read & Earn: the AI writes fresh articles every day, posted automatically (owner's request, 10 Dec 2026).
 * Evergreen, useful topics only (betting maths, money, football know-how, safe play) so the AI never has to invent news.
 * Ids are fixed per day and slot ("ai20261210a"), so running this many times, or on two servers, never posts twice.
 * A slot that fails (AI down) is simply tried again on the next run.
 */
export const DAILY_AI_ARTICLES = 3;

const TOPICS: string[] = [
  "How betting odds work: decimal odds, what they mean and how to turn them into a chance",
  "Bankroll management: how to set a betting budget and stick to it",
  "What 'value' means in betting and why the favourite is not always the best bet",
  "Accumulators explained: why more legs means bigger payouts but much smaller chances",
  "Double chance, draw no bet and handicap markets explained simply",
  "Over/under goals markets: how they work and what affects goals in a match",
  "Both teams to score (GG/NG): what to look at before picking it",
  "Home advantage in football: how much it really matters",
  "Reading team form properly: why the last five results can mislead you",
  "Cash out: when it helps you and when it costs you",
  "Responsible betting: signs that betting is no longer fun and what to do",
  "Chasing losses: why it is the fastest way to empty a wallet",
  "How to build a simple monthly budget in naira",
  "Saving small every day: how ₦500 a day adds up over a year",
  "Emergency funds: why you need one and how to start with little money",
  "How to spot online scams and fake investment schemes in Nigeria",
  "Protecting your accounts: strong passwords, OTPs and never sharing your PIN",
  "Buying airtime and data wisely: how to stretch your data bundle",
  "Side hustles you can start with a phone and little capital",
  "Understanding inflation and what it does to money kept under the pillow",
  "Expected goals (xG) explained for football fans",
  "Why big clubs still lose: upsets and how often they happen",
  "Injuries, suspensions and fixture congestion: what to check before a match",
  "Live (in-play) betting: how odds move during a match",
  "The bookmaker's margin: why the odds always add up to more than 100%",
  "Draws in football: why they are hard to predict and how often they happen",
  "Derby matches: why form often goes out of the window",
  "End-of-season football: motivation, relegation battles and dead rubbers",
  "European competitions explained: Champions League, Europa League and Conference League",
  "How league tables, goal difference and head-to-head tiebreakers work",
  "Setting goals for your money this year: simple steps that work",
  "Mobile money and bank transfers: tips to avoid failed or wrong transfers",
  "How referrals and rewards programmes work, and how to use them well",
  "Small business tips: keeping records and separating business and personal money",
  "Football tactics made simple: formations, pressing and counter-attacks",
  "Goalkeepers, set pieces and corners: the small things that decide matches",
  "Weather, pitch and travel: hidden factors in away matches",
  "Taking breaks: why time limits and deposit limits keep betting fun",
  "Probability basics everyone should know, with simple coin and dice examples",
  "Why 'sure odds' and fixed-match sellers are always scams",
];

const SYSTEM =
  "You write short, helpful articles for Wealthora Bet's Read & Earn page, read by Nigerian adults on their phones. " +
  "Plain, friendly English (an occasional light Nigerian expression is fine). Be accurate and practical. " +
  "Never invent statistics, news, quotes, team news or recent results; explain ideas with simple made-up examples clearly marked as examples. " +
  "Never promise wins or 'sure' bets; when betting comes up, encourage staying within a budget. " +
  'Answer ONLY with JSON: {"title": string (max 80 chars), "summary": string (one sentence, max 160 chars), "body": string}. ' +
  'The body is 450 to 650 words, paragraphs separated by a blank line, with 2 to 4 section headings written as lines starting with "## ". No other markdown.';

type Draft = { title: string; summary: string; body: string };

function parse(text: string | null): Draft | null {
  if (!text) return null;
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    const j = JSON.parse(text.slice(a, b + 1)) as Partial<Draft>;
    const title = String(j.title ?? "").trim().slice(0, 120);
    const summary = String(j.summary ?? "").trim().slice(0, 240);
    // The page shows plain text with "## " headings only, so drop bold/italic marks the AI adds anyway.
    const body = String(j.body ?? "").replace(/\r/g, "").replace(/\*\*|__/g, "").trim();
    if (!title || wordCount(body) < 250) return null;
    return { title, summary, body };
  } catch {
    return null;
  }
}

/** Make sure today's AI articles are posted. Returns how many were posted on this run. */
export async function ensureDailyArticles(now = new Date()): Promise<number> {
  const day = todayKey(now);
  const dayNo = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  const cfg = await getSettings();
  let posted = 0;
  for (let slot = 0; slot < DAILY_AI_ARTICLES; slot++) {
    const id = `ai${day.replace(/-/g, "")}${"abcdefghij"[slot]}`;
    if (await get("articles", id)) continue;
    const topic = TOPICS[(dayNo * DAILY_AI_ARTICLES + slot) % TOPICS.length];
    const draft = parse(await aiAnswer(SYSTEM, `Write today's article on: ${topic}.`));
    if (!draft) continue;
    const words = wordCount(draft.body);
    const at = nowIso();
    try {
      await transact([
        op.create("articles", id, {
          title: draft.title, summary: draft.summary || null, body: draft.body, points: cfg.readPoints, min_seconds: minSecondsFor(words), words,
          status: "published", publish_on: day, created_by: null, created_at: at, published_at: at,
        }),
        auditOp({ actor: null, action: `Read & Earn: AI posted article "${draft.title.slice(0, 80)}" (${cfg.readPoints} points)`, target: id }),
      ]);
      posted++;
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
  }
  return posted;
}
