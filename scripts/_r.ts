// Test helper (referral suite): puts pending data straight into the test database.
import "./load-env.ts";
import { create, first, newId, nowIso, Q } from "../src/server/appwrite.ts";

const mode = process.argv[2];
const user = async (email: string) => (await first<{ email: string }>("users", [Q.equal("email", email)]))!.$id;
const now = nowIso();
const kyc = (u: string) => create("kyc_submissions", newId(), { user_id: u, status: "pending", id_type: "NIN", id_last4: "4321", created_at: now });
const crypto = (u: string, amt: string, n: string) =>
  create("crypto_deposits", newId(), { user_id: u, asset: "ETH", amount_text: amt, from_address: "0x1111111111111111111111111111111111111111", tx_hash: "0x" + n.repeat(64).slice(0, 64), status: "pending_review", created_at: now });
if (mode === "prep") {
  const u = await user("alpha@example.com");
  await kyc(u);
  await crypto(u, "0.5", "a");
}
if (mode === "prepB") {
  const u = await user("bravo@example.com");
  await create("ledger_entries", newId(), { user_id: u, wallet: "funding", amount: 500000, kind: "deposit", status: "completed", ref: "DEP-BRAVO1", description: "Bank transfer · NGN", provider: "bank", created_at: now });
  await kyc(u);
}
if (mode === "again") await crypto(await user("alpha@example.com"), "0.2", "b");
console.log("db", mode, "ok");
process.exit(0);
