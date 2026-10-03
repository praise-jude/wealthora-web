import "server-only";
import { createHash } from "node:crypto";
import { APP_TIMEZONE, formatDateTime } from "@/lib/format";
import { get, list, listAll, Q, type Row } from "../appwrite";
import { getSettings } from "../settings";

export type ArticleRow = {
  title: string;
  summary: string | null;
  body: string;
  points: number;
  min_seconds: number;
  words: number | null;
  status: "draft" | "published";
  publish_on: string;
  created_at: string;
  published_at: string | null;
};
export type ReadRow = { user_id: string; article_id: string; started_at: string; rewarded: boolean | null; points: number | null; completed_at: string | null };

/** Today's date (YYYY-MM-DD) in the app's timezone. Articles go live on their publish date. */
export const todayKey = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: APP_TIMEZONE });
export const dayKeyOf = (iso: string) => todayKey(new Date(iso));

/** One read-row per member per article: a member can only ever earn from an article once. */
export const readRowId = (userId: string, articleId: string) => "ar" + createHash("sha256").update(`${userId}:${articleId}`).digest("hex").slice(0, 30);

export type ArticleCard = {
  id: string;
  title: string;
  summary: string | null;
  points: number;
  naira: number;
  minutes: number;
  publishOn: string;
  isToday: boolean;
  earned: boolean;
};

export type ReadingSummary = { today: string; dailyLimit: number; earnedToday: number; totalPoints: number; totalArticles: number; cards: ArticleCard[] };

const minutesFor = (a: Pick<ArticleRow, "words">) => Math.max(1, Math.round((a.words ?? 0) / 230));

export async function readingSummary(userId: string): Promise<ReadingSummary> {
  const today = todayKey();
  const cfg = await getSettings();
  const [articles, reads] = await Promise.all([
    list<ArticleRow>("articles", [Q.equal("status", "published"), Q.desc("publish_on"), Q.limit(100)]),
    listAll<ReadRow>("article_reads", [Q.equal("user_id", userId)]),
  ]);
  const byArticle = new Map(reads.map((r) => [r.article_id, r]));
  const rewarded = reads.filter((r) => r.rewarded);
  const cards: ArticleCard[] = articles.rows
    .filter((a) => a.publish_on <= today)
    .map((a) => ({
      id: a.$id,
      title: a.title,
      summary: a.summary,
      points: a.points,
      naira: a.points * cfg.readPointValue,
      minutes: minutesFor(a),
      publishOn: a.publish_on,
      isToday: a.publish_on === today,
      earned: !!byArticle.get(a.$id)?.rewarded,
    }));
  return {
    today,
    dailyLimit: cfg.readDailyLimit,
    earnedToday: rewarded.filter((r) => r.completed_at && dayKeyOf(r.completed_at) === today).length,
    totalPoints: rewarded.reduce((s, r) => s + (r.points ?? 0), 0),
    totalArticles: rewarded.length,
    cards,
  };
}

/** A member can open an article only when it's published and its publish date has arrived. */
export async function articleForMember(userId: string, id: string) {
  if (!/^[a-zA-Z0-9]{1,36}$/.test(id)) return null;
  const a = await get<ArticleRow>("articles", id);
  if (!a || a.status !== "published" || a.publish_on > todayKey()) return null;
  const read = await get<ReadRow>("article_reads", readRowId(userId, id));
  return { article: a, rewarded: !!read?.rewarded, earnedPoints: read?.points ?? 0 };
}

export async function earnedTodayCount(userId: string): Promise<number> {
  const since = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const rows = await listAll<ReadRow>("article_reads", [Q.equal("user_id", userId), Q.equal("rewarded", true), Q.gt("completed_at", since)]);
  const today = todayKey();
  return rows.filter((r) => r.completed_at && dayKeyOf(r.completed_at) === today).length;
}

export type AdminArticle = {
  id: string;
  title: string;
  summary: string | null;
  status: "draft" | "published";
  publishOn: string;
  points: number;
  words: number;
  readers: number;
  rewarded: number;
  pointsPaid: number;
  createdAt: string;
  live: boolean;
};

export async function listArticlesAdmin(): Promise<{ today: string; postedToday: number; articles: AdminArticle[] }> {
  const today = todayKey();
  const [articles, reads] = await Promise.all([
    list<ArticleRow>("articles", [Q.desc("publish_on"), Q.desc("created_at"), Q.limit(100)]),
    listAll<{ article_id: string; rewarded: boolean | null; points: number | null }>("article_reads", [Q.select(["article_id", "rewarded", "points"])]),
  ]);
  const stats = new Map<string, { readers: number; rewarded: number; points: number }>();
  for (const r of reads) {
    const s = stats.get(r.article_id) ?? { readers: 0, rewarded: 0, points: 0 };
    s.readers++;
    if (r.rewarded) {
      s.rewarded++;
      s.points += r.points ?? 0;
    }
    stats.set(r.article_id, s);
  }
  const rows = articles.rows.map((a): AdminArticle => {
    const s = stats.get(a.$id);
    return {
      id: a.$id,
      title: a.title,
      summary: a.summary,
      status: a.status,
      publishOn: a.publish_on,
      points: a.points,
      words: a.words ?? 0,
      readers: s?.readers ?? 0,
      rewarded: s?.rewarded ?? 0,
      pointsPaid: s?.points ?? 0,
      createdAt: formatDateTime(a.created_at),
      live: a.status === "published" && a.publish_on <= today,
    };
  });
  return { today, postedToday: rows.filter((r) => r.live && r.publishOn === today).length, articles: rows };
}

export async function getArticleAdmin(id: string): Promise<Row<ArticleRow> | null> {
  if (!/^[a-zA-Z0-9]{1,36}$/.test(id)) return null;
  return get<ArticleRow>("articles", id);
}
