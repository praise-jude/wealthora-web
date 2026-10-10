/**
 * Trust: member reviews and the public "proof" numbers.
 *
 * Reviews come only from signed-in members (one per member; editing it sends it back for approval) and show on the site only once
 * an admin approves them (Admin → Content). Admins can approve or hide, never write or edit a review, so every review shown is real.
 * Proof numbers are computed from the records: the AI Tips win/loss record by month, how fast withdrawals were paid, and recent
 * big wins (first name and initial only).
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { get, list, nowIso, op, Q, tableName, transact, update } from "./appwrite.ts";
import { sql } from "./sql.ts";

type ReviewRow = { user_id: string; name: string; city: string | null; text: string; rating: number; status: string; created_at: string };
export type Review = { id: string; name: string; city: string | null; text: string; rating: number; status: string; createdAt: string };
const view = (r: { $id: string } & ReviewRow): Review => ({ id: r.$id, name: r.name, city: r.city, text: r.text, rating: r.rating, status: r.status, createdAt: r.created_at });
const shortName = (full: string) => {
  const [a, b] = full.trim().split(/\s+/);
  return `${a ?? "Member"}${b ? ` ${b[0]!.toUpperCase()}.` : ""}`;
};

export async function myReview(userId: string): Promise<Review | null> {
  const r = await get<ReviewRow>("reviews", `rv${userId}`.slice(0, 80));
  return r ? view(r) : null;
}

export async function submitReview(user: { id: string; name: string }, rating: number, text: string, city: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const t = text.trim().replace(/\s+/g, " ");
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, error: "Pick 1 to 5 stars." };
  if (t.length < 15 || t.length > 400) return { ok: false, error: "Write 15 to 400 characters about your experience." };
  if (/https?:\/\/|www\.|@\w+\.\w+|\b0[789][01]\d{8}\b/i.test(t)) return { ok: false, error: "Please leave out links, emails and phone numbers." };
  const id = `rv${user.id}`.slice(0, 80);
  const row = { user_id: user.id, name: shortName(user.name), city: city.trim().slice(0, 40) || null, text: t, rating, status: "pending", created_at: nowIso() };
  await transact([(await get("reviews", id)) ? op.update("reviews", id, row) : op.create("reviews", id, row)]);
  return { ok: true, message: "Thank you! Your review shows on the site once our team has checked it." };
}

export async function approvedReviews(limit = 12): Promise<Review[]> {
  const { rows } = await list<ReviewRow>("reviews", [Q.equal("status", "approved"), Q.desc("created_at"), Q.limit(limit)]);
  return rows.map(view);
}
export async function reviewsForAdmin(): Promise<Review[]> {
  const { rows } = await list<ReviewRow>("reviews", [Q.desc("created_at"), Q.limit(100)]);
  return rows.map(view);
}
export async function setReview(id: string, status: "approved" | "hidden"): Promise<boolean> {
  if (!(await get("reviews", id))) return false;
  await update("reviews", id, { status });
  return true;
}

export type Proof = {
  tipsByMonth: { month: string; won: number; lost: number }[];
  payouts: { paid: number; medianMinutes: number | null };
  reviews: { count: number; average: number | null };
};

export async function proofNumbers(now = Date.now()): Promise<Proof> {
  const [tips, wd, rv] = await Promise.all([
    sql<{ month: string; won: number; lost: number }>(
      `SELECT substr(day, 1, 7) AS month, COUNT(*) FILTER (WHERE result = 'won')::int AS won, COUNT(*) FILTER (WHERE result = 'lost')::int AS lost
         FROM ${tableName("ai_tips")} WHERE result IN ('won', 'lost') GROUP BY 1 ORDER BY 1 DESC LIMIT 6`,
    ),
    sql<{ n: number; med: number | null }>(
      `SELECT COUNT(*)::int AS n, percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (paid_at::timestamptz - created_at::timestamptz)) / 60) AS med
         FROM ${tableName("withdrawals")} WHERE paid_at IS NOT NULL AND created_at > $1`,
      [new Date(now - 30 * 86_400_000).toISOString()],
    ),
    sql<{ n: number; avg: number | null }>(`SELECT COUNT(*)::int AS n, AVG(rating)::float AS avg FROM ${tableName("reviews")} WHERE status = 'approved'`),
  ]);
  const w = wd.rows[0], r = rv.rows[0];
  return {
    tipsByMonth: tips.rows.map((x) => ({ month: x.month, won: Number(x.won), lost: Number(x.lost) })),
    payouts: { paid: Number(w?.n ?? 0), medianMinutes: w?.med == null ? null : Math.round(Number(w.med)) },
    reviews: { count: Number(r?.n ?? 0), average: r?.avg == null ? null : Math.round(Number(r.avg) * 10) / 10 },
  };
}
