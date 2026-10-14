"use server";

import { revalidatePath } from "next/cache";
import { auditOp } from "@/server/audit";
import { transact } from "@/server/appwrite";
import { clientIp, requireUser } from "@/server/auth";
import { LIMIT_KEYS, LIMIT_LABEL, lossSince, setLimit, setRealityMinutes, startBreak, type LimitKey } from "@/server/rg";

export type RgFormState = { error?: string; success?: string } | undefined;

/** Set, change or remove one safer-gambling limit. Stricter applies now; looser waits 24 hours (enforced on the server). */
export async function saveLimit(_prev: RgFormState, form: FormData): Promise<RgFormState> {
  const user = await requireUser();
  const key = String(form.get("key") ?? "") as LimitKey;
  if (!LIMIT_KEYS.includes(key)) return { error: "Unknown limit." };
  const text = String(form.get("amount") ?? "").replace(/[,₦\s]/g, "");
  let value: number | null = null;
  if (form.get("remove") !== "on" && text !== "") {
    if (!/^\d{1,10}$/.test(text)) return { error: "Enter the limit as a whole number of naira, for example 20000." };
    value = Number(text) * 100;
  } else if (form.get("remove") !== "on") {
    return { error: "Enter an amount, or tick the box to remove this limit." };
  }
  const r = await setLimit(user.id, key, value);
  if (!r.ok) return { error: r.error };
  await transact([auditOp({ actor: user, action: `safer gambling: ${LIMIT_LABEL[key].toLowerCase()} → ${value === null ? "remove" : `₦${(value / 100).toLocaleString("en-US")}`}`, target: user.id, ip: await clientIp() })]);
  revalidatePath("/dashboard/limits");
  return { success: r.message };
}

/** Start a time-out or self-exclusion. It can't be undone or shortened, so the form asks the member to type a confirmation. */
export async function takeBreak(_prev: RgFormState, form: FormData): Promise<RgFormState> {
  const user = await requireUser();
  const kind = form.get("kind") === "exclusion" ? "exclusion" : "timeout";
  const days = Number(form.get("days"));
  if (form.get("confirm") !== "on") return { error: "Tick the box to confirm. Once it starts, it can't be shortened or cancelled." };
  const r = await startBreak(user.id, kind, days);
  if (!r.ok) return { error: r.error };
  await transact([auditOp({ actor: user, action: `safer gambling: started a ${kind === "exclusion" ? "self-exclusion" : "time-out"} of ${days} day${days === 1 ? "" : "s"}`, target: user.id, ip: await clientIp() })]);
  revalidatePath("/dashboard", "layout");
  return { success: r.message };
}

/** Reality check: what the pop-up shows (today's result across bets and games, Lagos day). */
export async function realityTodayAction(): Promise<{ loss: number }> {
  const user = await requireUser();
  const start = new Date(Date.parse(`${new Date(Date.now() + 3_600_000).toISOString().slice(0, 10)}T00:00:00+01:00`)).toISOString();
  return { loss: await lossSince(user.id, "real", start).catch(() => 0) };
}

/** Reality check: how often it pops up (0, 15, 30 or 60 minutes). */
export async function setRealityAction(minutes: number): Promise<RgFormState> {
  const user = await requireUser();
  if (!(await setRealityMinutes(user.id, Number(minutes)))) return { error: "Pick 15, 30 or 60 minutes, or off." };
  revalidatePath("/dashboard", "layout");
  return { success: Number(minutes) ? `Reality check every ${minutes} minutes.` : "Reality check switched off." };
}
