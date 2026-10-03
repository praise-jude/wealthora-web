/**
 * Give the welcome bonus to members who signed up before it existed. Safe to re-run: each member can only ever receive it
 * once (the ledger row id is derived from their id, the same one sign-up uses), so anyone who already has it is skipped.
 *
 *   npm run grant-welcome-bonus            shows who would get it
 *   npm run grant-welcome-bonus -- --yes   pays it
 *
 * The amount is the current "Welcome bonus for new members" setting (Admin → Settings), default ₦1,000.
 */
import "./load-env.ts";
import { get, isConflict, listAll, newId, nowIso, op, Q, transact } from "../src/server/appwrite.ts";

const go = process.argv.includes("--yes");
const row = await get<{ value: string }>("settings", "signupBonus");
const naira = row ? Number(row.value) : Number(process.env.SIGNUP_BONUS_NGN ?? 1000);
if (!Number.isFinite(naira) || naira <= 0) {
  console.log("The welcome bonus is set to 0, so there is nothing to pay.");
  process.exit(0);
}

const members = await listAll<{ name: string; email: string; disabled: boolean | null }>("users", [Q.equal("role", "user"), Q.select(["name", "email", "disabled"])]);
const eligible = members.filter((m) => !m.disabled);
console.log(`${eligible.length} active member(s); bonus ₦${naira.toLocaleString("en-US")} each (${go ? "paying" : "dry run"})`);

let paid = 0;
let skipped = 0;
for (const m of eligible) {
  const id = m.$id;
  if (await get("ledger_entries", `sb${id}`)) {
    skipped++;
    console.log(`  skip  ${m.email} (already has it)`);
    continue;
  }
  console.log(`  ${go ? "pay " : "would pay"} ${m.email}`);
  if (!go) continue;
  const now = nowIso();
  try {
    await transact([
      op.create("ledger_entries", `sb${id}`, {
        user_id: id, wallet: "reward", amount: Math.round(naira * 100), kind: "promo", status: "completed", ref: `BON-${id.slice(0, 8).toUpperCase()}`,
        description: "Welcome bonus", provider: null, created_at: now,
      }),
      op.create("notifications", newId(), {
        user_id: id, title: "A welcome bonus for you", body: `We added ₦${naira.toLocaleString("en-US")} to your Reward wallet as a welcome bonus.`, read_at: null, created_at: now,
      }),
      op.create("audit_log", newId(), {
        actor_id: null, actor_label: "System", action: `paid the welcome bonus ₦${naira.toLocaleString("en-US")} to ${m.email}`, target: id, reason: "Welcome bonus for existing members", ip: null, created_at: now,
      }),
    ]);
    paid++;
  } catch (e) {
    if (isConflict(e)) skipped++;
    else throw e;
  }
}
console.log(go ? `\nDone: paid ${paid}, skipped ${skipped}.` : `\nDry run only. Re-run with --yes to pay.`);
