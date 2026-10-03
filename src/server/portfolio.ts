import "server-only";
import { get, listAll, op, Q, type Op } from "./appwrite";

/** Lagos calendar day, YYYY-MM-DD. */
export const lagosDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(d);

/** What a member's open investments are worth right now (kobo). */
export async function portfolioTotal(userId: string): Promise<number> {
  const rows = await listAll<{ current_value: number }>("investments", [Q.equal("user_id", userId), Q.notEqual("status", "closed"), Q.select(["current_value"])]);
  return rows.reduce((s, r) => s + r.current_value, 0);
}

/** Today's valuation point for the performance chart: one row per member per day, replaced as the day goes on. */
export async function snapshotOp(userId: string, totalKobo: number): Promise<Op> {
  const date = lagosDay();
  const id = `ps${userId}${date.replace(/-/g, "")}`.slice(0, 36);
  const exists = await get("portfolio_snapshots", id).catch(() => null);
  return exists ? op.update("portfolio_snapshots", id, { value: totalKobo }) : op.create("portfolio_snapshots", id, { user_id: userId, date, value: totalKobo });
}
