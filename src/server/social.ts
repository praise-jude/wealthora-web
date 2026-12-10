import "server-only";
import { createHash } from "node:crypto";
import { acquireLock, create, get, listAll, newId, nowIso, Q, update } from "./appwrite";
import { lagosToday, matchDetail, scoresOn, type ScoreMatch } from "./scores";
import { sendTelegramPhoto, sendTelegramPhotoFile } from "./telegram";
import { socialCardImage } from "./socialcard";
import { site } from "@/lib/site";
import type { SocialCard } from "@/lib/socialcard";

/**
 * Social Media Manager. Every post is a picture (src/server/socialcard.tsx, served at /social/card/<id>) with a caption, sent to the
 * connected platforms through their official APIs:
 *   Telegram   TELEGRAM_BOT_TOKEN + TELEGRAM_TIPS_CHAT (the free channel, already used for tips)
 *   Facebook   FB_PAGE_ID + FB_PAGE_TOKEN (a long-lived Page access token with pages_manage_posts)
 *   Instagram  IG_USER_ID (the Instagram Business account linked to that Page) + the same FB_PAGE_TOKEN
 * WhatsApp has no API for Status or Channels, so admins download the picture and post it by hand.
 * Automatic posts: up to `max` a day (default 10) from the big leagues' live scores (goal, half-time, full-time; at most 3 per
 * match) and a morning card of today's big matches. Each comes from a source key (goal:<match>:2-1, ft:<match>, …) hashed into
 * its row id, so an event is never posted twice. Failed platforms are retried up to 3 times, 15 minutes apart.
 */
export type Platform = "telegram" | "facebook" | "instagram";
export const PLATFORMS: Platform[] = ["telegram", "facebook", "instagram"];
export type PostStatus = "review" | "queued" | "posted" | "failed" | "deleted";
export type PlatformResult = { ok: boolean; at: string; id?: string; error?: string };
export type SocialPost = {
  $id: string; kind: string; day: string; title: string; caption: string; card: string; status: PostStatus; post_at: string;
  attempts: number | null; results: string | null; created_by: string | null; created_at: string; posted_at: string | null;
};
/** bet = the betting line added under every caption (Telegram always; Facebook and Instagram only while betMeta is on). */
export type SocialCfg = { on: boolean; auto: boolean; max: number; bet: string; betMeta: boolean };
export const BET_LINE = "⚽ Bet on football at WealthoraBet: wealthorabet.com\n18+ · Please bet responsibly";

const CFG = "socialCfg", SEEN = "socialSeen";
const BIG = new Set(["CL", "PL", "PD", "SA", "BL1", "FL1"]);
const TAGS: Record<string, string> = { CL: "UCL", PL: "PremierLeague", PD: "LaLiga", SA: "SerieA", BL1: "Bundesliga", FL1: "Ligue1" };
const PER_MATCH = 3, MAX_TRIES = 3, RETRY_MS = 15 * 60_000;
const GRAPH = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION?.trim() || "v23.0"}`;
const env = (k: string) => process.env[k]?.trim() || "";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const cardUrl = (id: string, jpeg = false) => `${site.url}/social/card/${id}${jpeg ? "?f=jpg" : ""}`;
export const parseResults = (p: Pick<SocialPost, "results">): Partial<Record<Platform, PlatformResult>> => {
  try {
    return p.results ? JSON.parse(p.results) : {};
  } catch {
    return {};
  }
};

// ---------- settings and connections ----------

export async function getSocialCfg(): Promise<SocialCfg> {
  const row = await get<{ value: string }>("settings", CFG).catch(() => null);
  const v = (() => {
    try {
      return row ? (JSON.parse(row.value) as Partial<SocialCfg>) : {};
    } catch {
      return {};
    }
  })();
  const bet = typeof v.bet === "string" ? v.bet.trim().slice(0, 300) : BET_LINE;
  return { on: v.on !== false, auto: v.auto !== false, max: Math.min(30, Math.max(1, Number(v.max) || 10)), bet, betMeta: v.betMeta !== false };
}
export async function saveSocialCfg(v: SocialCfg, adminId: string): Promise<void> {
  const value = JSON.stringify(v);
  if (await get("settings", CFG).catch(() => null)) await update("settings", CFG, { value, updated_by: adminId, updated_at: nowIso() });
  else await create("settings", CFG, { value, updated_by: adminId, updated_at: nowIso() });
}

/** Which platforms have their keys set (no network call). */
export const configured = (p: Platform) =>
  p === "telegram" ? Boolean(env("TELEGRAM_BOT_TOKEN") && env("TELEGRAM_TIPS_CHAT")) : p === "facebook" ? Boolean(env("FB_PAGE_ID") && env("FB_PAGE_TOKEN")) : Boolean(env("IG_USER_ID") && env("FB_PAGE_TOKEN"));

async function graph(path: string, body?: Record<string, string>): Promise<Record<string, unknown>> {
  const token = env("FB_PAGE_TOKEN");
  const res = body
    ? await fetch(`${GRAPH()}/${path}`, { method: "POST", body: new URLSearchParams({ ...body, access_token: token }), signal: AbortSignal.timeout(30_000) })
    : await fetch(`${GRAPH()}/${path}${path.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(15_000) });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string } };
  if (!res.ok || j.error) throw new Error(j.error?.message ?? `HTTP ${res.status}`);
  return j;
}

/** Live check of each platform for the admin page: connected (and to what), or why not. */
export async function connectionStatus(): Promise<Record<Platform | "whatsapp", { ok: boolean; detail: string }>> {
  const check = async (p: Platform): Promise<{ ok: boolean; detail: string }> => {
    if (!configured(p))
      return { ok: false, detail: p === "telegram" ? "Set TELEGRAM_BOT_TOKEN and TELEGRAM_TIPS_CHAT in the server settings." : p === "facebook" ? "Set FB_PAGE_ID and FB_PAGE_TOKEN in the server settings." : "Set IG_USER_ID (and FB_PAGE_TOKEN) in the server settings." };
    try {
      if (p === "telegram") return { ok: true, detail: `Channel ${env("TELEGRAM_TIPS_CHAT")}` };
      if (p === "facebook") return { ok: true, detail: `Page: ${String((await graph(`${env("FB_PAGE_ID")}?fields=name`)).name ?? "connected")}` };
      return { ok: true, detail: `@${String((await graph(`${env("IG_USER_ID")}?fields=username`)).username ?? "connected")}` };
    } catch (e) {
      return { ok: false, detail: `Key set but refused: ${e instanceof Error ? e.message : "error"}` };
    }
  };
  const [telegram, facebook, instagram] = await Promise.all(PLATFORMS.map(check));
  return { telegram: telegram!, facebook: facebook!, instagram: instagram!, whatsapp: { ok: false, detail: "No API for Status or Channels: download the picture and post it yourself." } };
}

// ---------- publishing ----------

async function sendTo(p: Platform, post: SocialPost, cfg: SocialCfg): Promise<PlatformResult> {
  const at = nowIso();
  // Meta needs written permission for gambling promotion (Nigeria), so its line can be switched off there; Telegram always gets it.
  const caption = cfg.bet && (p === "telegram" || cfg.betMeta) ? `${post.caption}\n\n${cfg.bet}` : post.caption;
  try {
    if (p === "telegram") {
      // Upload the picture itself: Telegram gives up fetching a link when drawing the card takes too long (busy match nights).
      let ok = false;
      try {
        const png = new Uint8Array(await (await socialCardImage(JSON.parse(post.card) as SocialCard)).arrayBuffer());
        ok = await sendTelegramPhotoFile(env("TELEGRAM_TIPS_CHAT"), png, esc(caption));
      } catch (e) {
        console.error("[social] card upload failed", e instanceof Error ? e.message : e);
      }
      if (!ok) ok = await sendTelegramPhoto(env("TELEGRAM_TIPS_CHAT"), cardUrl(post.$id), esc(caption));
      return ok ? { ok, at } : { ok, at, error: "Telegram refused the picture (is the bot still an admin of the channel?)" };
    }
    if (p === "facebook") {
      const j = await graph(`${env("FB_PAGE_ID")}/photos`, { url: cardUrl(post.$id), caption });
      return { ok: true, at, id: String(j.post_id ?? j.id ?? "") };
    }
    const ig = env("IG_USER_ID");
    const made = await graph(`${ig}/media`, { image_url: cardUrl(post.$id, true), caption: caption.slice(0, 2200) });
    const pub = await graph(`${ig}/media_publish`, { creation_id: String(made.id) });
    return { ok: true, at, id: String(pub.id ?? "") };
  } catch (e) {
    return { ok: false, at, error: (e instanceof Error ? e.message : "error").slice(0, 200) };
  }
}

/** Send one post to every connected platform it hasn't reached yet; records each answer. */
export async function publishPost(post: SocialPost): Promise<SocialPost> {
  const results = parseResults(post);
  const targets = PLATFORMS.filter((p) => configured(p) && !results[p]?.ok);
  const cfg = await getSocialCfg();
  for (const p of targets) results[p] = await sendTo(p, post, cfg);
  const reached = PLATFORMS.filter((p) => results[p]?.ok);
  const failed = targets.filter((p) => !results[p]!.ok);
  const status: PostStatus = failed.length ? "failed" : reached.length ? "posted" : "failed";
  const patch = { results: JSON.stringify(results), status, attempts: (post.attempts ?? 0) + 1, posted_at: reached.length ? (post.posted_at ?? nowIso()) : post.posted_at };
  await update("social_posts", post.$id, patch);
  return { ...post, ...patch };
}

/** Post everything that's due (queued, or failed and ready for a retry). A few per run, one run at a time across servers. */
export async function publishDue(now = Date.now()): Promise<number> {
  if (!PLATFORMS.some(configured)) return 0;
  let release: () => Promise<void>;
  try {
    release = await acquireLock("social-publish", 0);
  } catch {
    return 0;
  }
  try {
    const due = (await listAll<SocialPost>("social_posts", [Q.equal("status", ["queued", "failed"]), Q.lt("post_at", new Date(now).toISOString()), Q.limit(50)]))
      .filter((p) => p.status === "queued" || ((p.attempts ?? 0) < MAX_TRIES && Object.values(parseResults(p)).every((r) => now - Date.parse(r!.at) > RETRY_MS)))
      .sort((a, b) => a.post_at.localeCompare(b.post_at))
      .slice(0, 4);
    for (const p of due) await publishPost(p);
    return due.length;
  } finally {
    await release();
  }
}

// ---------- making posts ----------

export async function addPost(p: { id?: string; kind: string; title: string; caption: string; card: SocialCard; status: PostStatus; postAt?: string; by?: string | null }, now = Date.now()): Promise<string | null> {
  const id = p.id ?? newId();
  try {
    await create("social_posts", id, {
      kind: p.kind, day: lagosToday(now), title: p.title.slice(0, 150), caption: p.caption.slice(0, 2200), card: JSON.stringify(p.card), status: p.status,
      post_at: p.postAt ?? new Date(now).toISOString(), attempts: 0, results: null, created_by: p.by ?? null, created_at: nowIso(), posted_at: null,
    });
    return id;
  } catch {
    return null; // already made (same source) by another run
  }
}

const sourceId = (source: string) => `sp${createHash("sha1").update(source).digest("hex").slice(0, 30)}`;
const link = `${site.url}/matches`;
const lagosTime = (iso: string) => new Date(Date.parse(iso) + 3_600_000).toISOString().slice(11, 16);

function scoreCaption(kind: "live" | "ht" | "ft", m: ScoreMatch, event: string | null): string {
  const s = m.score ?? { home: 0, away: 0 };
  const line = `${m.home.name} ${s.home}–${s.away} ${m.away.name}`;
  const head = kind === "live" ? `⚽ GOAL! ${line}${m.minute ? ` (${m.minute})` : ""}` : kind === "ht" ? `⏸ Half-time: ${line}` : `🏁 Full-time: ${line}`;
  return `${head}\n${event ? `${event}\n` : ""}🏆 ${m.league}\n\nLive scores on WealthoraBet: ${link}\n#WealthoraBet #${TAGS[m.code] ?? "Football"} #LiveScores`;
}

/** The newest goal of a live match, e.g. "Goal: Vinícius Jr 67'" (needs the match details; plain "Goal!" without them). */
async function latestGoal(m: ScoreMatch): Promise<string | null> {
  const d = await matchDetail(m.id).catch(() => null);
  const g = d?.events.filter((e) => e.kind === "goal" || e.kind === "pen" || e.kind === "own").at(-1);
  if (!g) return null;
  return `${g.kind === "own" ? "Own goal" : g.kind === "pen" ? "Penalty" : "Goal"}: ${g.text} ${g.minute}${g.extra ? `+${g.extra}` : ""}'`;
}

/**
 * Make today's automatic posts from the live scores (run with housekeeping). The first look of a day only records the scores,
 * so goals scored before it aren't posted late. Returns how many posts were made.
 */
export async function makeSocialPosts(now = Date.now()): Promise<number> {
  const cfg = await getSocialCfg();
  if (!cfg.on) return 0;
  const day = lagosToday(now);
  const status: PostStatus = cfg.auto ? "queued" : "review";
  const today = (await listAll<SocialPost>("social_posts", [Q.equal("day", day), Q.limit(500)])).filter((p) => p.kind !== "custom" && p.status !== "deleted");
  let left = cfg.max - today.length;
  if (left <= 0) return 0;
  const scores = (await scoresOn(day, now).catch(() => [] as ScoreMatch[])).filter((m) => BIG.has(m.code));
  let made = 0;

  // Morning card: today's big matches (from 08:00 Lagos, once).
  const hour = new Date(now + 3_600_000).getUTCHours();
  const upcoming = scores.filter((m) => m.status === "upcoming");
  if (hour >= 8 && upcoming.length >= 2 && !today.some((p) => p.kind === "fixtures")) {
    const label = new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    const card: SocialCard = { kind: "fixtures", day: label, matches: upcoming.slice(0, 7).map((m) => ({ time: lagosTime(m.kickoff), league: m.league, home: m.home.name, away: m.away.name })) };
    const caption = `📅 Big matches today, ${label}\n\n${upcoming.slice(0, 10).map((m) => `${lagosTime(m.kickoff)} ${m.home.name} v ${m.away.name} (${m.league})`).join("\n")}\n\nLive scores on WealthoraBet: ${link}\n#WealthoraBet #Football`;
    if (await addPost({ id: sourceId(`fixtures:${day}`), kind: "fixtures", title: `Big matches today (${upcoming.length})`, caption, card, status }, now)) {
      made++;
      left--;
    }
  }

  // Score changes since the last look.
  const row = await get<{ value: string }>("settings", SEEN).catch(() => null);
  const prev = row ? (JSON.parse(row.value) as { day: string; seen: Record<string, string>; per: Record<string, number> }) : null;
  const before = prev?.day === day ? prev : null;
  const per = before?.per ?? {};
  const seen: Record<string, string> = Object.fromEntries(scores.map((m) => [String(m.id), `${m.status}|${m.score ? `${m.score.home}-${m.score.away}` : ""}`]));
  if (before) {
    for (const m of scores) {
      if (left <= 0) break;
      const was = before.seen[String(m.id)];
      const now_ = seen[String(m.id)]!;
      if (!was || was === now_ || (per[m.id] ?? 0) >= PER_MATCH || !m.score) continue;
      const [wasStatus, wasScore] = was.split("|");
      const goals = (s: string | undefined) => (s ? s.split("-").reduce((a, x) => a + Number(x), 0) : 0);
      const kind: "live" | "ht" | "ft" | null =
        m.status === "ft" && wasStatus !== "ft" ? "ft" : m.status === "ht" && wasStatus === "live" ? "ht" : m.status === "live" && goals(`${m.score.home}-${m.score.away}`) > goals(wasScore) ? "live" : null;
      if (!kind) continue;
      // Full-time always gets its post; a goal or half-time only while the match still has room for its final one.
      if (kind !== "ft" && (per[m.id] ?? 0) >= PER_MATCH - 1) continue;
      const event = kind === "live" ? (await latestGoal(m)) ?? "Goal!" : kind === "ht" ? "Half-time" : `Full-time: ${m.score.home > m.score.away ? `${m.home.name} win` : m.score.home < m.score.away ? `${m.away.name} win` : "a draw"}`;
      const card: SocialCard = { kind, league: m.league, home: { name: m.home.name }, away: { name: m.away.name }, score: m.score, minute: kind === "live" ? m.minute : null, event };
      const source = kind === "live" ? `goal:${m.id}:${m.score.home}-${m.score.away}` : `${kind}:${m.id}`;
      const title = `${kind === "live" ? "Goal" : kind === "ht" ? "Half-time" : "Full-time"}: ${m.home.name} ${m.score.home}–${m.score.away} ${m.away.name}`;
      if (await addPost({ id: sourceId(source), kind, title, caption: scoreCaption(kind, m, kind === "live" ? event : null), card, status }, now)) {
        per[m.id] = (per[m.id] ?? 0) + 1;
        made++;
        left--;
      }
    }
  }
  const value = JSON.stringify({ day, seen, per });
  if (row) await update("settings", SEEN, { value, updated_at: nowIso() });
  else await create("settings", SEEN, { value, updated_by: null, updated_at: nowIso() });
  return made;
}

/** Make the automatic posts, then send whatever is due. */
export async function socialRun(now = Date.now()): Promise<number> {
  const made = await makeSocialPosts(now).catch((e) => (console.error("[social] make failed:", e instanceof Error ? e.message : e), 0));
  const sent = await publishDue(now);
  return made + sent;
}

export async function recentPosts(limit = 60): Promise<SocialPost[]> {
  return (await listAll<SocialPost>("social_posts", [Q.notEqual("status", "deleted"), Q.desc("created_at"), Q.limit(limit)])).slice(0, limit);
}
