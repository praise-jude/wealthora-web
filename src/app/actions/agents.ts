"use server";

import { revalidatePath } from "next/cache";
import { count, get, newId, nowIso, op, Q, transact, withLock } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { MAX_AGENT_BPS, MAX_SALES_BPS, payAgent, PERIOD_RE } from "@/server/agents";
import { clientIp, findUserByEmail, requireAdmin, requireUser } from "@/server/auth";
import { AGENT_CHECK_FEES, CAC_TYPES, type CacType, checkAgentBusiness, checkAgentPhone } from "@/server/idcheck";
import { realBalance } from "@/server/betting";
import { notifyAdmins } from "@/server/telegram";

export type AgentState = { error?: string; success?: string } | undefined;

/** Make a member an agent, change their commission rate, or (rate left empty with "remove" ticked) stop them being one. */
export async function setAgent(_prev: AgentState, form: FormData): Promise<AgentState> {
  const admin = await requireAdmin("rewards.manage");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const remove = form.get("remove") === "on";
  const rateText = String(form.get("rate") ?? "").trim().replace("%", "");
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 300) return { error: "Give a reason (5–300 characters). It's stored in the audit log." };
  const member = email ? await findUserByEmail(email) : null;
  if (!member) return { error: "No member has that email address." };
  if (member.$id === admin.id) return { error: "You can't change your own agent status." };
  const ip = await clientIp();

  if (remove) {
    await transact([
      op.update("users", member.$id, { agent: false }),
      auditOp({ actor: admin, action: `removed agent status from ${member.email}`, target: member.$id, reason, ip }),
    ]);
    revalidatePath("/admin/agents");
    return { success: `${member.name} is no longer an agent. Months already paid stay paid.` };
  }
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(rateText)) return { error: "Enter the commission as a percentage, for example 20." };
  const bps = Math.round(Number(rateText) * 100);
  if (bps < 0 || bps > MAX_AGENT_BPS) return { error: `Commission can be 0% to ${MAX_AGENT_BPS / 100}%.` };
  const salesText = String(form.get("salesRate") ?? "").trim().replace("%", "") || "0";
  if (!/^\d(\.\d{1,2})?$/.test(salesText)) return { error: "Enter the commission on counter stakes as a percentage, for example 2. Use 0 for none." };
  const salesBps = Math.round(Number(salesText) * 100);
  if (salesBps > MAX_SALES_BPS) return { error: `Commission on counter stakes can be 0% to ${MAX_SALES_BPS / 100}%.` };
  await transact([
    op.update("users", member.$id, { agent: true, agent_bps: bps, agent_sales_bps: salesBps }),
    op.create("notifications", newId(), {
      user_id: member.$id, title: "You are a Wealthora Bet agent",
      body: `You earn ${bps / 100}% of the net revenue from your customers${salesBps ? ` and ${salesBps / 100}% of the stakes on bets you place at your counter` : ""}, paid monthly into your Funding wallet. Open the Agent area to register and fund customers.`,
      read_at: null, created_at: nowIso(),
    }),
    auditOp({ actor: admin, action: `set ${member.email} as an agent at ${bps / 100}% of net revenue and ${salesBps / 100}% of counter stakes`, target: member.$id, reason, ip }),
  ]);
  revalidatePath("/admin/agents");
  revalidatePath("/dashboard", "layout");
  return { success: `${member.name} is an agent at ${bps / 100}%.` };
}

/** Pay one agent's commission for a month that has ended. Each month can be paid once. */
export async function payAgentAction(agentId: string, period: string): Promise<AgentState> {
  const admin = await requireAdmin("rewards.manage");
  if (typeof agentId !== "string" || !/^[a-zA-Z0-9]{1,36}$/.test(agentId) || typeof period !== "string" || !PERIOD_RE.test(period)) return { error: "Invalid request." };
  if (agentId === admin.id) return { error: "You can't pay your own commission. Ask another admin." };
  const ip = await clientIp();
  const r = await payAgent(agentId, period, admin.id, (action, target) => auditOp({ actor: admin, action, target, ip }));
  if (!r.ok) return { error: r.error };
  revalidatePath("/admin/agents");
  return { success: r.message };
}

const APPLICATION_SUBJECT = "Agent application";
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** A member asks to become an agent. It lands in Admin → Support as a request; an admin decides in Admin → Agents. */
export async function applyToBeAgent(_prev: AgentState, form: FormData): Promise<AgentState> {
  const user = await requireUser();
  const about = String(form.get("about") ?? "").trim();
  if (about.length < 20 || about.length > 1500) return { error: "Tell us a little about how you'll bring in members (20 to 1,500 characters)." };
  const me = await get<{ agent: boolean | null }>("users", user.id);
  if (me?.agent) return { error: "You are already an agent." };
  const open = await count("support_tickets", [Q.equal("user_id", user.id), Q.equal("subject", APPLICATION_SUBJECT), Q.notEqual("status", "closed")]);
  if (open > 0) return { error: "We already have your application. We'll reply under Support." };
  // Optional registered business (CAC). The phone on the account is always checked; both need the applicant's consent (NDPA).
  const regType = String(form.get("regType") ?? "");
  const regNumber = String(form.get("regNumber") ?? "").trim();
  if (regNumber && !(regType in CAC_TYPES)) return { error: "Choose the registration type (RC, BN or IT) for your business number." };
  if (regNumber && !/^(RC|BN|IT)?\s*\d{1,10}$/i.test(regNumber)) return { error: "Enter the CAC number as digits, for example 1234567." };
  if (form.get("consent") !== "on") return { error: "Please agree to the phone and business checks so we can review your application." };
  // The checks are paid by the applicant (owner's choice, 26 Nov 2026), at what Korapay charges us: ₦100 phone, ₦400 CAC.
  const maxFee = AGENT_CHECK_FEES.phone + (regNumber ? AGENT_CHECK_FEES.cac : 0);
  const balance = await realBalance(user.id);
  if (balance < maxFee) return { error: `The verification checks cost ${naira(maxFee)}, paid from your wallet, which has ${naira(balance)}. Add money and apply again.` };
  // Korapay Identity checks (agents are our own business customers). They never block the application: the results go to the
  // admins only (audit log + admin alert), not into the member's ticket.
  const phoneCheck = await checkAgentPhone(user.phone, user.name);
  const bizCheck = regNumber ? await checkAgentBusiness(regType as CacType, regNumber) : null;
  const checks = [phoneCheck.note, ...(bizCheck ? [bizCheck.note] : [])];
  // Only checks Korapay answered are charged (a skipped or unanswered one costs us nothing, so it costs the member nothing).
  const fee = (phoneCheck.billed ? AGENT_CHECK_FEES.phone : 0) + (bizCheck?.billed ? AGENT_CHECK_FEES.cac : 0);
  const id = newId();
  const now = nowIso();
  const charged = fee > 0
    ? await withLock(`funding:${user.id}`, async () => {
        // The balance can't go below zero: if it dropped while the checks ran, the house covers the fee.
        if ((await realBalance(user.id)) < fee) return 0;
        await transact([
          op.create("ledger_entries", `ag${id}`, { user_id: user.id, wallet: "funding", amount: -fee, kind: "id_check_fee", status: "completed", ref: `AGCHK-${id}`, description: `Agent application checks: ${[phoneCheck.billed && "phone", bizCheck?.billed && "CAC business"].filter(Boolean).join(" + ")}`, provider: "korapay", created_at: now }),
        ]);
        return fee;
      })
    : 0;
  await transact([
    op.create("support_tickets", id, { user_id: user.id, subject: APPLICATION_SUBJECT, status: "open", category: "My account", last_from: "member", updated_at: now, created_at: now }),
    op.create("ticket_messages", newId(), { ticket_id: id, author_id: user.id, author_role: "member", body: `I would like to become an agent.\n\n${about}${regNumber ? `\n\nRegistered business: ${regType} ${regNumber}` : ""}`, created_at: now }),
    auditOp({ actor: user, action: "applied to become an agent", target: id, reason: `${charged ? `fee ${naira(charged)} · ` : ""}${checks.join(" | ")}`.slice(0, 500), ip: await clientIp() }),
  ]);
  await notifyAdmins("New agent application", `${user.name} (${user.email})\n${checks.join("\n")}`).catch(() => {});
  revalidatePath("/admin/support");
  revalidatePath("/dashboard/agent");
  return { success: `Application sent${charged ? ` (verification checks: ${naira(charged)} from your wallet)` : ""}. We'll reply under Support, usually within a few days.` };
}
