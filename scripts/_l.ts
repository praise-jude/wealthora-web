// Test helper (live-update suite): Ada becomes verified and gets a pending crypto claim; "newclaim" adds another.
import "./load-env.ts";
import { create, first, newId, nowIso, Q } from "../src/server/appwrite.ts";

const mode = process.argv[2];
const ada = (await first<{ email: string }>("users", [Q.equal("email", "adaeze@wealthora.test")]))!.$id;
const claim = (amt: string, n: string) =>
  create("crypto_deposits", newId(), { user_id: ada, asset: "ETH", amount_text: amt, from_address: "0x1111111111111111111111111111111111111111", tx_hash: "0x" + n.repeat(64).slice(0, 64), status: "pending_review", created_at: nowIso() });
if (mode === "crypto") {
  await create("kyc_submissions", newId(), { user_id: ada, status: "verified", level: 2, id_type: "NIN", id_last4: "1234", reviewed_at: nowIso(), created_at: new Date(Date.now() + 1000).toISOString() });
  await claim("0.5", "a");
}
if (mode === "newclaim") await claim("0.777", "c");
console.log("db", mode, "ok");
process.exit(0);
