"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { first, get, newId, nowIso, op, Q, transact, withLock } from "@/server/appwrite";
import { clientIp, requireAdmin } from "@/server/auth";
import { realBalance } from "@/server/betting";
import { notifyAdmins } from "@/server/telegram";

/**
 * Super admin only: add to or take from a member's Funding wallet (corrections, removing test credit). A reason is required; a
 * debit can never take the wallet below zero; it is written as an "adjustment" in the member's history, kept in the audit log
 * with the reason, and every admin is alerted.
 */
export async function adjustBalanceAction(userId: string, amountNaira: string, reason: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const admin = await requireAdmin("settings.manage");
  if (admin.role !== "super_admin") return { ok: false, error: "Only a super admin can adjust balances." };
  if (!/^[A-Za-z0-9]{1,40}$/.test(String(userId))) return { ok: false, error: "Unknown member." };
  const amount = Math.round(Number(String(amountNaira ?? "").replace(/[,\s₦]/g, "")) * 100);
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 100_000_000 * 100) return { ok: false, error: "Enter an amount, e.g. -800000 to take away or 5000 to add." };
  const why = String(reason ?? "").trim().replace(/\s+/g, " ").slice(0, 200);
  if (why.length < 5) return { ok: false, error: "Give the reason (it goes in the audit log and the member's history)." };
  const u = await get<{ name: string }>("users", userId).catch(() => null);
  if (!u) return { ok: false, error: "Unknown member." };
  const naira = (k: number) => `₦${(Math.abs(k) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  const r = await withLock(`funding:${userId}`, async (): Promise<string | null> => {
    const balance = await realBalance(userId);
    if (amount < 0 && balance + amount < 0) return `The wallet has ${naira(balance)}: you can take at most that.`;
    const id = newId();
    await transact([
      op.create("ledger_entries", `adj${id}`, { user_id: userId, wallet: "funding", amount, kind: "adjustment", status: "completed", ref: `ADJ-${id.slice(0, 10).toUpperCase()}`, description: `Balance ${amount > 0 ? "added" : "removed"} by admin: ${why}`.slice(0, 290), provider: "admin", created_at: nowIso() }),
    ]);
    return null;
  });
  if (r) return { ok: false, error: r };
  await audit({ actor: admin, action: `${amount > 0 ? "added" : "removed"} ${naira(amount)} ${amount > 0 ? "to" : "from"} a Funding wallet`, target: userId, reason: why, ip: await clientIp() }).catch(() => {});
  await notifyAdmins("Wallet balance adjusted", `${admin.name} ${amount > 0 ? "added" : "removed"} ${naira(amount)} ${amount > 0 ? "to" : "from"} ${u.name}'s wallet. Reason: ${why}`).catch(() => {});
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/admin/wallets");
  return { ok: true, message: `${naira(amount)} ${amount > 0 ? "added to" : "removed from"} the wallet.` };
}

/** Super admin: find a member by email for the "Adjust a wallet" box (name and Funding balance). */
export async function findWalletAction(email: string): Promise<{ ok: true; id: string; name: string; balance: number } | { ok: false; error: string }> {
  const admin = await requireAdmin("settings.manage");
  if (admin.role !== "super_admin") return { ok: false, error: "Only a super admin can adjust balances." };
  const e = String(email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { ok: false, error: "Enter the member's email address." };
  const u = await first<{ name: string }>("users", [Q.equal("email", e)]);
  if (!u) return { ok: false, error: "No member has that email." };
  return { ok: true, id: u.$id, name: u.name, balance: await realBalance(u.$id) };
}
