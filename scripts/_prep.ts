// Test helper: prepares a freshly reset test database. Modes: kyc (Ada verified), two (second approver on), one (stuck crypto claims).
import "./load-env.ts";
import { create, first, newId, nowIso, Q } from "../src/server/appwrite.ts";

const modes = process.argv.slice(2);
const ada = (await first<{ email: string }>("users", [Q.equal("email", "adaeze@wealthora.test")]))!.$id;
if (modes.includes("kyc") || modes.includes("one")) {
  await create("kyc_submissions", newId(), { user_id: ada, status: "verified", level: 2, id_type: "NIN", id_last4: "1234", reviewed_at: nowIso(), created_at: new Date(Date.now() + 1000).toISOString() });
}
if (modes.includes("two")) await create("settings", "cryptoTwoApprovers", { value: "true", updated_by: null, updated_at: nowIso() });
if (modes.includes("one")) {
  await create("crypto_deposits", newId(), { user_id: ada, asset: "ETH", amount_text: "1.2", from_address: "0x1111111111111111111111111111111111111111", tx_hash: "0x" + "ab".repeat(32), status: "pending_review", created_at: nowIso() });
  await create("crypto_deposits", newId(), { user_id: ada, asset: "BTC", amount_text: "2", from_address: "bc1qsenderxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", tx_hash: "cd".repeat(32), status: "awaiting_second_approval", credit_amount: 1234500000, first_approver_id: "someoneelse", created_at: nowIso() });
}
process.exit(0);
