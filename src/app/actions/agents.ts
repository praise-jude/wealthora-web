"use server";

import { revalidatePath } from "next/cache";
import { newId, nowIso, op, transact } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { MAX_AGENT_BPS, payAgent, PERIOD_RE } from "@/server/agents";
import { clientIp, findUserByEmail, requireAdmin } from "@/server/auth";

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
  await transact([
    op.update("users", member.$id, { agent: true, agent_bps: bps }),
    op.create("notifications", newId(), {
      user_id: member.$id, title: "You are a Wealthora Bet agent",
      body: `You earn ${bps / 100}% of the net revenue from members who join with your referral link, paid monthly into your Funding wallet. See your numbers under Referrals.`,
      read_at: null, created_at: nowIso(),
    }),
    auditOp({ actor: admin, action: `set ${member.email} as an agent at ${bps / 100}% commission`, target: member.$id, reason, ip }),
  ]);
  revalidatePath("/admin/agents");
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
