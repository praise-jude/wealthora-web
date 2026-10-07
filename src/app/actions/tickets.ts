"use server";

import { revalidatePath } from "next/cache";
import { first, nowIso, Q, tableName, transact } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAgent } from "@/server/auth";
import type { BetRow } from "@/server/betting";
import { sql } from "@/server/sql";

/**
 * An agent records that they have paid a cash ticket out to the customer who holds it. Only the agent's own cash tickets
 * (placed with no customer account), only once they have won or been cancelled, and only once: the update only succeeds while
 * the ticket is still unpaid, so the same ticket can never be marked twice (a second agent tab or a double tap gets an error).
 */
export async function markTicketPaidAction(ref: string): Promise<{ error?: string; success?: string }> {
  const agent = await requireAgent();
  if (typeof ref !== "string" || !/^BET-[A-F0-9]{8}$/.test(ref)) return { error: "That ticket wasn't found." };
  const bet = await first<BetRow & { cash_paid_at?: string | null }>("bets", [Q.equal("ref", ref)]);
  if (!bet || bet.user_id !== agent.id || bet.placed_by) return { error: "Only your own cash tickets can be marked as paid." };
  if (bet.cash_paid_at) return { error: `This ticket was already paid out on ${new Date(bet.cash_paid_at).toLocaleString("en-GB", { timeZone: "Africa/Lagos" })}. Do not pay it again.` };
  if (bet.status !== "won" && bet.status !== "void") return { error: bet.status === "open" ? "This ticket hasn't been decided yet." : "This ticket didn't win, so there is nothing to pay." };
  const at = nowIso();
  const r = await sql(`UPDATE ${tableName("bets")} SET cash_paid_at = $1 WHERE id = $2 AND cash_paid_at IS NULL`, [at, bet.$id]);
  if (!r.rowCount) return { error: "This ticket was already paid out. Do not pay it again." };
  const amount = bet.status === "won" ? (bet.payout ?? 0) : bet.stake;
  await transact([auditOp({ actor: agent, action: `paid out cash ticket ${ref} · ₦${(amount / 100).toLocaleString("en-US")}`, target: ref, ip: await clientIp() })]).catch(() => {});
  revalidatePath(`/agent/ticket/${ref}`);
  revalidatePath("/agent/sales");
  return { success: `Ticket ${ref} marked as paid. Keep the ticket.` };
}

