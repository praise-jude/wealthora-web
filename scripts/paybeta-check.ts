/**
 * Paybeta connectivity check: confirms the API key is accepted and shows the wallet balance and which host/key is in use.
 * Read-only against Paybeta (a balance lookup); it never sends airtime or moves value.
 *   npm run check:paybeta
 */
import "./load-env.ts";
import { paybetaBalance, paybetaEnabled, paybetaIsTest, paybetaUrl } from "../src/server/paybeta.ts";

if (!paybetaEnabled()) {
  console.log("Paybeta is OFF: set PAYBETA_API_KEY in .env.local (and the Vercel environment) to switch it on.");
  process.exit(0);
}
console.log(`Host:  ${paybetaUrl()}`);
console.log(`Mode:  ${paybetaIsTest() ? "sandbox (PB_TEST_ key — no real value moves)" : "live"}`);

const b = await paybetaBalance();
if (b.ok) console.log(`Wallet balance: ₦${(b.balanceKobo / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`);
else console.log(`Balance check failed: ${b.error} (key may be wrong, or the balance path differs on your plan — the purchase calls still work)`);
