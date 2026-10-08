"use server";

import { revalidatePath } from "next/cache";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { isAdminRole } from "@/server/rbac";
import { askAssistant, flagChat, testAssistant, type AssistantReply } from "@/server/assistant";
import { createGroup, joinGroup, ownerAction, type GroupRules } from "@/server/groups";
import { getLang } from "@/server/lang";
import { chatMessages, moderateChat, postChat, shareBetInChat, type ChatMsg } from "@/server/matchchat";
import { releaseSavings, setSavePlan, setWinTarget } from "@/server/savings";
import { betLimits, getSettings } from "@/server/settings";
import { effectiveBoostTop } from "@/server/promotions";

export type SimpleState = { error?: string; success?: string; code?: string } | undefined;
const kobo = (text: unknown) => {
  const t = String(text ?? "").replace(/[,\s₦]/g, "");
  return /^\d{1,9}(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : NaN;
};
async function rules(): Promise<GroupRules | null> {
  const cfg = await getSettings();
  return cfg.realBetting ? { limits: betLimits(cfg), boost: cfg.accaBoost, boostTop: await effectiveBoostTop(cfg.accaBoostTop) } : null;
}

// ---------- Group tickets ----------

export async function createGroupAction(selectionIds: string[], title: string, targetText: string, shareText: string): Promise<SimpleState> {
  const user = await requireUser();
  const r = await rules();
  if (!r) return { error: "Group tickets are only for real-money betting." };
  if (!Array.isArray(selectionIds) || selectionIds.length > 30 || selectionIds.some((x) => typeof x !== "string" || x.length > 80)) return { error: "Your slip couldn't be read. Refresh and try again." };
  const target = kobo(targetText), share = kobo(shareText);
  if (!Number.isFinite(target) || !Number.isFinite(share)) return { error: "Enter the pool target and your share as amounts, for example 5000 and 1000." };
  const ip = await clientIp();
  const res = await createGroup(user.id, selectionIds, String(title ?? ""), target, share, r, (action, target2) => auditOp({ actor: user, action, target: target2, ip }));
  if (!res.ok) return { error: res.error };
  revalidatePath("/dashboard/group");
  return { success: res.message, code: res.code };
}

export async function joinGroupAction(code: string, amountText: string): Promise<SimpleState> {
  const user = await requireUser();
  const r = await rules();
  if (!r) return { error: "Group tickets are only for real-money betting." };
  const amount = kobo(amountText);
  if (!Number.isFinite(amount)) return { error: "Enter your share as an amount, for example 1000." };
  const ip = await clientIp();
  const res = await joinGroup(user.id, String(code ?? "").slice(0, 10), amount, r, (action, target) => auditOp({ actor: user, action, target, ip }));
  revalidatePath(`/dashboard/group/${String(code).toUpperCase()}`);
  revalidatePath("/dashboard", "layout");
  return res.ok ? { success: res.message, code: res.code } : { error: res.error };
}

export async function groupOwnerAction(code: string, action: "place" | "cancel"): Promise<SimpleState> {
  const user = await requireUser();
  const r = await rules();
  if (!r || (action !== "place" && action !== "cancel")) return { error: "That can't be done right now." };
  const res = await ownerAction(user.id, String(code ?? "").slice(0, 10), action, r);
  revalidatePath(`/dashboard/group/${String(code).toUpperCase()}`);
  revalidatePath("/dashboard", "layout");
  return res.ok ? { success: res.message } : { error: res.message };
}

// ---------- Win & Save, win target ----------

export async function savePlanAction(_prev: SimpleState, form: FormData): Promise<SimpleState> {
  const user = await requireUser();
  const pct = Number(form.get("pct") ?? 0);
  const until = String(form.get("until") ?? "").trim();
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return { error: "Choose a valid unlock date." };
  const r = await setSavePlan(user.id, Math.round(pct), until || null);
  if (!r.ok) return { error: r.error };
  revalidatePath("/dashboard/savings");
  return { success: pct > 0 ? `Saved: ${pct}% of every win goes into your Win & Save pot.` : "Win & Save is off. Money already saved stays saved until it unlocks." };
}

export async function winTargetAction(_prev: SimpleState, form: FormData): Promise<SimpleState> {
  const user = await requireUser();
  if (form.get("clear") === "1") {
    await setWinTarget(user.id, 0, 0, null);
    revalidatePath("/dashboard/savings");
    return { success: "Win target removed." };
  }
  const target = kobo(form.get("target")), amount = kobo(form.get("amount"));
  if (!Number.isFinite(target) || !Number.isFinite(amount)) return { error: "Enter the target and the amount to withdraw, for example 50000 and 40000." };
  const r = await setWinTarget(user.id, target, amount, {
    bankName: String(form.get("bankName") ?? "").trim().replace(/\s+/g, " "),
    account: String(form.get("account") ?? "").replace(/\s/g, ""),
    accountName: String(form.get("accountName") ?? "").trim().replace(/\s+/g, " "),
  });
  if (!r.ok) return { error: r.error };
  revalidatePath("/dashboard/savings");
  return { success: "Win target saved. When your wallet reaches it, the withdrawal is requested for you (KYC must be verified)." };
}

export async function releaseSavingsAction(_prev: SimpleState, form: FormData): Promise<SimpleState> {
  const user = await requireUser();
  const amount = kobo(form.get("amount"));
  if (!Number.isFinite(amount)) return { error: "Enter an amount." };
  const r = await releaseSavings(user.id, amount);
  revalidatePath("/dashboard", "layout");
  return r.ok ? { success: r.message } : { error: r.error };
}

// ---------- Ask Wealthora ----------

export async function askAction(question: string): Promise<AssistantReply> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.aiDailyQuestions) return { ok: false, error: "The assistant isn't switched on." };
  return askAssistant(user.id, user.name.split(" ")[0] ?? "", String(question ?? ""), await getLang(), cfg.aiDailyQuestions, isAdminRole(user.role));
}

/** Admin → System Health: send the connected AI one test question. */
export async function testAssistantAction() {
  await requireAdmin("health.read");
  return testAssistant();
}

/** Admin → AI chats: flag or unflag an answer. */
export async function flagChatAction(id: string, flagged: boolean, note: string): Promise<{ ok: boolean }> {
  const admin = await requireAdmin("support.manage");
  if (!/^[a-zA-Z0-9]{1,40}$/.test(String(id))) return { ok: false };
  const ok = await flagChat(id, Boolean(flagged), String(note ?? ""));
  if (ok) {
    const { transact } = await import("@/server/appwrite");
    await transact([auditOp({ actor: admin, action: `${flagged ? "flagged" : "unflagged"} an Ask Wealthora answer${flagged && note ? `: ${String(note).slice(0, 120)}` : ""}`, target: id, ip: await clientIp() })]).catch(() => {});
  }
  return { ok };
}

/** Admin → System Health: run auto-repair now. */
export async function runAutoRepairAction() {
  const admin = await requireAdmin("health.read");
  const { autoRepairNow } = await import("@/server/autorepairRunner");
  const run = await autoRepairNow();
  const { transact } = await import("@/server/appwrite");
  await transact([auditOp({ actor: admin, action: `ran auto-repair: ${run.fixed} fixed, ${run.warnings} warnings, ${run.errors} errors`, ip: await clientIp() })]).catch(() => {});
  return { fixed: run.fixed, warnings: run.warnings, errors: run.errors };
}

// ---------- Watch-party chat ----------

export async function chatPollAction(fixtureId: string): Promise<ChatMsg[]> {
  const user = await requireUser();
  if (!/^[a-zA-Z0-9]{1,40}$/.test(String(fixtureId))) return [];
  return chatMessages(fixtureId, user.id);
}

export async function chatPostAction(fixtureId: string, text: string): Promise<{ error?: string; messages?: ChatMsg[] }> {
  const user = await requireUser();
  if (!/^[a-zA-Z0-9]{1,40}$/.test(String(fixtureId))) return { error: "That match wasn't found." };
  const r = text === "\u0000share" ? await shareBetInChat(user.id, fixtureId) : await postChat(user.id, fixtureId, String(text ?? ""));
  if (!r.ok) return { error: r.error };
  return { messages: await chatMessages(fixtureId, user.id) };
}

export async function chatModerateAction(messageId: string, mute: boolean): Promise<{ ok: boolean }> {
  const admin = await requireAdmin("support.manage");
  if (!/^[a-zA-Z0-9]{1,40}$/.test(String(messageId))) return { ok: false };
  const r = await moderateChat(messageId, Boolean(mute));
  const { transact } = await import("@/server/appwrite");
  await transact([auditOp({ actor: admin, action: `removed a match chat message${mute ? " and muted its author" : ""}`, target: messageId, ip: await clientIp() })]).catch(() => {});
  return r;
}
