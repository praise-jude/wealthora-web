"use server";

import { revalidatePath } from "next/cache";
import { minSecondsFor, wordCount } from "@/lib/rewards";
import { create, get, isConflict, newId, nowIso, op, transact, update, withLock } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { articleForMember, earnedTodayCount, readRowId, todayKey, type ArticleRow, type ReadRow } from "@/server/queries/articles";

const K = 100;

// =================================================================================================================
// Members: read and earn
// =================================================================================================================
export type ReadingState = {
  ok: boolean;
  error?: string;
  rewarded: boolean;
  points: number;
  naira: number;
  /** Seconds the member must spend on the page before they can claim (decided by the server). */
  minSeconds: number;
  limitReached: boolean;
};

const empty = (error: string): ReadingState => ({ ok: false, error, rewarded: false, points: 0, naira: 0, minSeconds: 0, limitReached: false });

/** Called when the article page opens. Starts a fresh reading session (the clock lives on the server). */
export async function beginReading(articleId: string): Promise<ReadingState> {
  const user = await requireUser();
  const found = await articleForMember(user.id, articleId);
  if (!found) return empty("This article isn't available.");
  const { article, rewarded } = found;
  const cfg = await getSettings();
  const base = { ok: true, rewarded, points: article.points, naira: article.points * cfg.readPointValue, minSeconds: article.min_seconds };
  if (rewarded) return { ...base, limitReached: false };

  const id = readRowId(user.id, articleId);
  const existing = await get<ReadRow>("article_reads", id);
  const now = nowIso();
  if (!existing) {
    try {
      await create("article_reads", id, { user_id: user.id, article_id: articleId, started_at: now, rewarded: false });
    } catch (e) {
      if (!isConflict(e)) throw e;
      await update("article_reads", id, { started_at: now });
    }
  } else {
    // Every page open is a new reading session: the member must spend the minimum time on THIS visit.
    await update("article_reads", id, { started_at: now });
  }
  return { ...base, limitReached: (await earnedTodayCount(user.id)) >= cfg.readDailyLimit };
}

export type ClaimResult = { ok: true; points: number; naira: number; message: string } | { ok: false; error: string; waitSeconds?: number };

/**
 * Claim the points for an article. The server checks, in this order: the article is live; this member hasn't earned it
 * already; the daily limit; and that enough REAL time passed since the page opened (the client cannot fake this).
 * The credit is one atomic transaction with a deterministic ledger id, so it can never be paid twice.
 */
export async function claimReadingReward(articleId: string): Promise<ClaimResult> {
  const user = await requireUser();
  const found = await articleForMember(user.id, articleId);
  if (!found) return { ok: false, error: "This article isn't available." };
  if (found.rewarded) return { ok: false, error: "You've already earned the points for this article." };
  const article = found.article;
  const cfg = await getSettings();
  const rowId = readRowId(user.id, articleId);

  return withLock(`read:${rowId}`, async (): Promise<ClaimResult> => {
    const row = await get<ReadRow>("article_reads", rowId);
    if (!row) return { ok: false, error: "Open the article and read it first." };
    if (row.rewarded) return { ok: false, error: "You've already earned the points for this article." };

    if ((await earnedTodayCount(user.id)) >= cfg.readDailyLimit) return { ok: false, error: `You've reached today's limit of ${cfg.readDailyLimit} articles. Come back tomorrow for more.` };

    const elapsed = (Date.now() - new Date(row.started_at).getTime()) / 1000;
    if (elapsed < article.min_seconds) {
      const wait = Math.ceil(article.min_seconds - elapsed);
      return { ok: false, error: `Keep reading, just ${wait} more second${wait === 1 ? "" : "s"}.`, waitSeconds: wait };
    }

    const points = article.points;
    const kobo = points * cfg.readPointValue * K;
    const now = nowIso();
    try {
      await transact([
        op.update("article_reads", rowId, { rewarded: true, points, completed_at: now }),
        // Deterministic id (30 chars of the read row id): this article can only ever pay this member once.
        op.create("ledger_entries", `rd${rowId.slice(2)}`, {
          user_id: user.id, wallet: "reward", amount: kobo, kind: "read", status: "completed", ref: `RDA-${rowId.slice(2, 8).toUpperCase()}`,
          description: `Read & Earn · ${article.title}`.slice(0, 300), provider: null, created_at: now,
        }),
      ]);
    } catch (e) {
      if (isConflict(e)) return { ok: false, error: "You've already earned the points for this article." };
      console.error(e);
      return { ok: false, error: "Couldn't save your reward. Nothing was lost. Please try again." };
    }
    revalidatePath("/dashboard", "layout");
    return { ok: true, points, naira: points * cfg.readPointValue, message: `+${points} points · ₦${(points * cfg.readPointValue).toLocaleString("en-NG")} added to your Reward wallet` };
  });
}

// =================================================================================================================
// Admins: post articles
// =================================================================================================================
export type ArticleFormState = { error?: string; success?: string; id?: string } | undefined;

function parseForm(form: FormData, defaultPoints: number): { error: string } | { data: { title: string; summary: string; body: string; points: number; publishOn: string; status: "draft" | "published" } } {
  const title = String(form.get("title") ?? "").trim().replace(/\s+/g, " ");
  const summary = String(form.get("summary") ?? "").trim().replace(/\s+/g, " ");
  const body = String(form.get("body") ?? "").replace(/\r\n/g, "\n").trim();
  const points = Math.round(Number(form.get("points") ?? defaultPoints));
  const publishOn = String(form.get("publishOn") ?? "") || todayKey();
  const status = form.get("status") === "draft" ? "draft" : "published";
  if (title.length < 4 || title.length > 200) return { error: "Give the post a title (4–200 characters)." };
  if (summary.length > 400) return { error: "The short summary is too long (400 characters max)." };
  if (body.length < 200) return { error: "Write the article itself, at least a few paragraphs (200 characters minimum). Members can only earn from real reading." };
  if (body.length > 20_000) return { error: "The article is too long (20,000 characters max)." };
  if (!Number.isInteger(points) || points < 1 || points > 100) return { error: "Points must be a whole number from 1 to 100." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publishOn) || Number.isNaN(Date.parse(publishOn))) return { error: "Choose a valid publish date." };
  const maxAhead = todayKey(new Date(Date.now() + 60 * 86_400_000));
  if (publishOn > maxAhead) return { error: "You can schedule posts up to 60 days ahead." };
  return { data: { title, summary, body, points, publishOn, status } };
}

/** Post a new article. Only admins with rewards.manage can post; members just read. */
export async function createArticle(_prev: ArticleFormState, form: FormData): Promise<ArticleFormState> {
  const admin = await requireAdmin("rewards.manage");
  const parsed = parseForm(form, (await getSettings()).readPoints);
  if ("error" in parsed) return { error: parsed.error };
  const { title, summary, body, points, publishOn, status } = parsed.data;
  const words = wordCount(body);
  const id = newId();
  const now = nowIso();
  await transact([
    op.create("articles", id, {
      title, summary: summary || null, body, points, min_seconds: minSecondsFor(words), words, status, publish_on: publishOn,
      created_by: admin.id, created_at: now, published_at: status === "published" ? now : null,
    }),
    auditOp({ actor: admin, action: `${status === "published" ? "posted" : "saved as draft"} Read & Earn article "${title.slice(0, 80)}" (${points} points, live ${publishOn})`, target: id, ip: await clientIp() }),
  ]);
  revalidatePath("/admin/read-and-earn");
  revalidatePath("/dashboard/read-and-earn");
  return { success: status === "published" ? `Posted. Members can read it ${publishOn === todayKey() ? "now" : `from ${publishOn}`}.` : "Saved as a draft. Members can't see it yet.", id };
}

export async function updateArticle(_prev: ArticleFormState, form: FormData): Promise<ArticleFormState> {
  const admin = await requireAdmin("rewards.manage");
  const id = String(form.get("id") ?? "");
  if (!/^[a-zA-Z0-9]{1,36}$/.test(id)) return { error: "Invalid request." };
  const existing = await get<ArticleRow>("articles", id);
  if (!existing) return { error: "Article not found." };
  const parsed = parseForm(form, (await getSettings()).readPoints);
  if ("error" in parsed) return { error: parsed.error };
  const { title, summary, body, points, publishOn, status } = parsed.data;
  const words = wordCount(body);
  await transact([
    op.update("articles", id, {
      title, summary: summary || null, body, points, min_seconds: minSecondsFor(words), words, status, publish_on: publishOn,
      published_at: status === "published" ? (existing.published_at ?? nowIso()) : null,
    }),
    auditOp({ actor: admin, action: `edited Read & Earn article "${title.slice(0, 80)}" (${status}, ${points} points, live ${publishOn})`, target: id, ip: await clientIp() }),
  ]);
  revalidatePath("/admin/read-and-earn");
  revalidatePath("/dashboard/read-and-earn");
  return { success: "Saved.", id };
}

export async function setArticleStatus(form: FormData): Promise<{ ok: boolean; error?: string }> {
  const admin = await requireAdmin("rewards.manage");
  const id = String(form.get("id") ?? "");
  const status = String(form.get("status") ?? "");
  if (!/^[a-zA-Z0-9]{1,36}$/.test(id) || !["draft", "published"].includes(status)) return { ok: false, error: "Invalid request." };
  const a = await get<ArticleRow>("articles", id);
  if (!a) return { ok: false, error: "Article not found." };
  await transact([
    op.update("articles", id, { status, published_at: status === "published" ? (a.published_at ?? nowIso()) : null }),
    auditOp({ actor: admin, action: `${status === "published" ? "published" : "unpublished"} Read & Earn article "${a.title.slice(0, 80)}"`, target: id, ip: await clientIp() }),
  ]);
  revalidatePath("/admin/read-and-earn");
  revalidatePath("/dashboard/read-and-earn");
  return { ok: true };
}
