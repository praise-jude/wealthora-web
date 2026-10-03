/**
 * Load the company's starting crypto wallets (BTC, ETH, USDT-TON) into Appwrite. Checksum-validated, safe to re-run.
 * After this, add or disable wallets in Admin → Crypto.
 *   npm run db:seed-wallets
 */
import "./load-env.ts";
import { create, first, newId, nowIso, Q } from "../src/server/appwrite.ts";
import { DEFAULT_ADDRESSES, validAddress, type AssetId } from "../src/lib/crypto.ts";

for (const [asset, address] of Object.entries(DEFAULT_ADDRESSES) as [AssetId, string][]) {
  if (!validAddress(asset, address)) {
    console.error(`REFUSING: ${asset} address ${address} fails its checksum.`);
    process.exit(1);
  }
  const existing = await first("crypto_wallets", [Q.equal("asset", asset), Q.equal("address", address)]);
  if (existing) {
    console.log(`already present: ${asset} ${address}`);
    continue;
  }
  await create("crypto_wallets", newId(), { asset, address, label: "Company wallet", status: "active", created_by: null, created_at: nowIso() });
  console.log(`added: ${asset} ${address}`);
}
