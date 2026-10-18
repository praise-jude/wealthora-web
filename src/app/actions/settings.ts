"use server";

import { revalidatePath } from "next/cache";
import { SETTING_DEFS } from "@/lib/settings";
import { get, nowIso, op, transact, type Op } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { openDemoFixtures, voidFixture } from "@/server/betting";
import { clearSettingsCache, getSettings } from "@/server/settings";
import { waNumber } from "@/server/whatsapp";

export type SettingsState = { error?: string; success?: string } | undefined;

/**
 * Save platform rules. Super admin only (settings.manage). Every change is range-checked on the server, needs a reason,
 * and is written to the audit log as "old → new".
 */
export async function saveSettings(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const admin = await requireAdmin("settings.manage");
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 300) return { error: "Say why you're changing the rules (5–300 characters). It's stored in the audit log." };

  const current = await getSettings();
  const changes: { key: string; label: string; from: string; to: string; value: string }[] = [];

  for (const def of SETTING_DEFS) {
    const raw = String(form.get(def.key) ?? "").trim().replace(/,/g, "");
    if (raw === "") continue;
    const n = Number(raw);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return { error: `${def.label}: enter a whole number.` };
    if (n < def.min || n > def.max) return { error: `${def.label}: must be between ${def.min.toLocaleString("en-US")} and ${def.max.toLocaleString("en-US")}.` };
    if (n !== current[def.key]) changes.push({ key: def.key, label: def.label, from: String(current[def.key]), to: String(n), value: String(n) });
  }
  const signupsOpen = form.get("signupsOpen") === "on";
  if (signupsOpen !== current.signupsOpen) changes.push({ key: "signupsOpen", label: "New sign-ups", from: current.signupsOpen ? "open" : "closed", to: signupsOpen ? "open" : "closed", value: String(signupsOpen) });

  const cryptoTwo = form.get("cryptoTwoApprovers") === "on";
  if (cryptoTwo !== current.cryptoTwoApprovers) changes.push({ key: "cryptoTwoApprovers", label: "Second approver for large crypto credits", from: current.cryptoTwoApprovers ? "required" : "not required", to: cryptoTwo ? "required" : "not required", value: String(cryptoTwo) });

  const flagChange = (key: "realBetting" | "virtualReal" | "maintenanceMode" | "cashOut" | "accaBoost" | "accaInsurance" | "missions" | "instantPayouts" | "adminTwoStep" | "transfersWhilePaused" | "billsKyc" | "apiSales" | "liveVideoMembersOnly" | "autoLive" | "marketGH" | "marketKE" | "calTips", label: string, on: string, off: string) => {
    const next = form.get(key) === "on";
    if (next !== current[key]) changes.push({ key, label, from: current[key] ? on : off, to: next ? on : off, value: String(next) });
  };
  let demoCancelled = 0;
  if (form.get("realBetting") === "on") {
    if (!current.realBetting && form.get("realBettingConfirm") !== "on") return { error: "Tick the box confirming you hold the betting licence needed to take real-money bets." };
    // Real stakes can't be taken on made-up matches: any demo fixture still open is cancelled (demo stakes go back as play money).
    const ip = await clientIp();
    for (const f of await openDemoFixtures()) {
      const r = await voidFixture(f.$id, (action, target) => auditOp({ actor: admin, action: `${action} · switching to real money`, target, ip }));
      if (!r.ok) return { error: `Couldn't cancel the demo fixture ${f.home} v ${f.away}: ${r.error}` };
      demoCancelled++;
    }
  }
  flagChange("realBetting", "Real-money betting", "ON", "off");
  if (form.get("virtualReal") === "on" && !current.virtualReal && form.get("virtualRealConfirm") !== "on") {
    return { error: "Tick the box confirming your licence covers virtual games with real money before switching them on." };
  }
  flagChange("virtualReal", "Real-money virtual games", "ON", "off");
  // A country opens only with its own betting licence confirmed.
  if (form.get("marketGH") === "on" && !current.marketGH && form.get("marketGHConfirm") !== "on") return { error: "Tick the box confirming you hold the Gaming Commission of Ghana licence before opening Ghana." };
  if (form.get("marketKE") === "on" && !current.marketKE && form.get("marketKEConfirm") !== "on") return { error: "Tick the box confirming you hold the Kenyan BCLB licence before opening Kenya." };
  flagChange("marketGH", "Ghana (cedi deposits and withdrawals)", "OPEN", "closed");
  flagChange("marketKE", "Kenya (shilling deposits and withdrawals)", "OPEN", "closed");
  flagChange("maintenanceMode", "Maintenance mode", "ON", "off");
  flagChange("cashOut", "Cash out", "on", "off");
  flagChange("apiSales", "Sell developer API plans", "ON", "off");
  flagChange("liveVideoMembersOnly", "Live video for depositing members only", "ON", "off");
  flagChange("autoLive", "Live betting on every covered match (automatic live odds)", "ON", "off");
  flagChange("calTips", "AI Tips and Pro use calibrated chances", "ON", "off");
  flagChange("transfersWhilePaused", "Send money between members while betting is paused", "ON", "off");
  flagChange("billsKyc", "Airtime & Bills only with verified ID (KYC)", "required", "not required");
  flagChange("accaBoost", "Accumulator boost", "on", "off");
  flagChange("accaInsurance", "Acca insurance", "on", "off");
  flagChange("missions", "Daily missions", "on", "off");
  flagChange("instantPayouts", "Instant payouts", "on", "off");
  if (form.get("adminTwoStep") === "on" && !current.adminTwoStep && !admin.twoStep) {
    return { error: "Set up two-step login on your own account first (Dashboard → Settings), or you would lock yourself out of the Admin Centre." };
  }
  flagChange("adminTwoStep", "Two-step login required for admins", "required", "optional");
  const textChange = (key: "maintenanceMessage" | "bannerText" | "streamHosts" | "proTelegramLink" | "adminWhatsapp", label: string) => {
    const next = String(form.get(key) ?? "").trim().replace(/\s+/g, " ");
    if (next !== current[key]) changes.push({ key, label, from: current[key] ? "“" + current[key].slice(0, 60) + "”" : "none", to: next ? "“" + next.slice(0, 60) + "”" : "none", value: next });
    return next;
  };
  const maint = textChange("maintenanceMessage", "Maintenance message");
  const banner = textChange("bannerText", "Site notice");
  const hosts = textChange("streamHosts", "Licensed video providers");
  if (hosts.length > 500) return { error: "Licensed video providers can be up to 500 characters." };
  const proLink = textChange("proTelegramLink", "AI Tips Pro Telegram invite link");
  if (proLink && !/^https:\/\/t\.me\/[\w+/-]{3,120}$/.test(proLink)) return { error: "The Pro Telegram link must be a Telegram invite link, like https://t.me/+AbCdEf123." };
  const adminWa = textChange("adminWhatsapp", "Admin WhatsApp numbers");
  if (adminWa && adminWa.split(/[,;]+/).some((x) => x.trim() && !waNumber(x))) return { error: "Admin WhatsApp numbers: enter phone numbers like +2348053774667, separated by commas." };
  if (maint.length > 300 || banner.length > 300) return { error: "Notices can be up to 300 characters." };
  const level = form.get("bannerLevel") === "warning" ? "warning" : "info";
  if (level !== current.bannerLevel) changes.push({ key: "bannerLevel", label: "Site notice style", from: current.bannerLevel, to: level, value: level });

  const cardMin = changes.find((c) => c.key === "cardMin") ? Number(changes.find((c) => c.key === "cardMin")!.to) : current.cardMin;
  const cardMax = changes.find((c) => c.key === "cardMax") ? Number(changes.find((c) => c.key === "cardMax")!.to) : current.cardMax;
  if (cardMin > cardMax) return { error: "The online payment minimum can't be higher than the maximum." };
  const next = (key: (typeof SETTING_DEFS)[number]["key"]) => {
    const c = changes.find((x) => x.key === key);
    return c ? Number(c.to) : current[key];
  };
  if (next("minStake") > next("maxStake")) return { error: "The minimum stake can't be higher than the maximum stake." };
  if (next("maxPayout") < next("minStake")) return { error: "The maximum payout can't be lower than the minimum stake." };

  const demoNote = demoCancelled ? ` ${demoCancelled} demo fixture${demoCancelled === 1 ? "" : "s"} cancelled.` : "";
  if (demoCancelled) {
    revalidatePath("/");
    revalidatePath("/dashboard", "layout");
    revalidatePath("/admin", "layout");
  }
  if (changes.length === 0) return { success: demoCancelled ? `Rules unchanged.${demoNote}` : "Nothing changed." };

  const now = nowIso();
  const ops: Op[] = [];
  for (const c of changes) {
    const exists = await get("settings", c.key);
    ops.push(exists ? op.update("settings", c.key, { value: c.value, updated_by: admin.id, updated_at: now }) : op.create("settings", c.key, { value: c.value, updated_by: admin.id, updated_at: now }));
  }
  ops.push(
    auditOp({
      actor: admin,
      action: `changed platform rules: ${changes.map((c) => `${c.label} ${c.from} → ${c.to}`).join("; ")}`,
      reason,
      ip: await clientIp(),
    }),
  );
  await transact(ops);
  clearSettingsCache();
  revalidatePath("/admin", "layout");
  revalidatePath("/dashboard", "layout");
  revalidatePath("/");
  return { success: `Saved ${changes.length} change${changes.length > 1 ? "s" : ""}. The new rules apply immediately.${demoNote}` };
}


/** Quick switch on the Crypto page: require (or not) a second approver for large crypto credits. Super admin only; reason + audit log. */
export async function setCryptoTwoApprovers(on: boolean, _prev: SettingsState, form: FormData): Promise<SettingsState> {
  const admin = await requireAdmin("settings.manage");
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 300) return { error: "Say why (5–300 characters). It's stored in the audit log." };
  const now = nowIso();
  const exists = await get("settings", "cryptoTwoApprovers");
  await transact([
    exists ? op.update("settings", "cryptoTwoApprovers", { value: String(on), updated_by: admin.id, updated_at: now }) : op.create("settings", "cryptoTwoApprovers", { value: String(on), updated_by: admin.id, updated_at: now }),
    auditOp({ actor: admin, action: `${on ? "turned ON" : "turned OFF"} the second approver for large crypto credits`, reason, ip: await clientIp() }),
  ]);
  clearSettingsCache();
  revalidatePath("/admin", "layout");
  return { success: on ? "Second approver is now required for large crypto credits." : "One approver can now credit crypto deposits." };
}
