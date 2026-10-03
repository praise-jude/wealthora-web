"use server";

import { revalidatePath } from "next/cache";
import { bulkCreate, first, listAll, newId, nowIso, op, Q, transact } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";

export type BroadcastState = { error?: string; success?: string } | undefined;

/** Send a message to every active member, or to one member by email. Appears in their Notifications; audit-logged. */
export async function sendNotification(_prev: BroadcastState, form: FormData): Promise<BroadcastState> {
  const admin = await requireAdmin("content.manage");
  const audience = String(form.get("audience") ?? "all");
  const title = String(form.get("title") ?? "").trim();
  const body = String(form.get("body") ?? "").trim();
  if (title.length < 3 || title.length > 150) return { error: "Give the message a title (3–150 characters)." };
  if (body.length < 5 || body.length > 900) return { error: "Write the message (5–900 characters)." };
  const now = nowIso();
  const ip = await clientIp();

  if (audience === "one") {
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const u = email ? await first<{ name: string }>("users", [Q.equal("email", email)]) : null;
    if (!u) return { error: "No member has that email address." };
    await transact([
      op.create("notifications", newId(), { user_id: u.$id, title, body, read_at: null, created_at: now }),
      auditOp({ actor: admin, action: `sent a notification to ${email}: ${title}`, target: u.$id, ip }),
    ]);
    revalidatePath("/dashboard", "layout");
    return { success: `Sent to ${u.name}.` };
  }

  const members = await listAll<{ role: string; disabled: boolean | null }>("users", [Q.equal("role", "user"), Q.select(["role", "disabled"])]);
  const active = members.filter((m) => !m.disabled);
  if (active.length === 0) return { error: "There are no members to send to yet." };
  await bulkCreate("notifications", active.map((m) => ({ $id: newId(), user_id: m.$id, title, body, read_at: null, created_at: now })));
  await transact([auditOp({ actor: admin, action: `sent a notification to all members (${active.length}): ${title}`, ip })]);
  revalidatePath("/dashboard", "layout");
  return { success: `Sent to ${active.length} member${active.length === 1 ? "" : "s"}.` };
}
