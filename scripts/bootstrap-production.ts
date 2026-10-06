/**
 * First-time setup of a REAL (empty) database: the company crypto wallets.
 * No demo members, no demo money. Safe to re-run: anything already there is left alone.
 *
 *   npm run db:setup && npm run bootstrap-production
 *   ADMIN_PASSWORD='a-long-password' npm run create-admin -- you@company.com "Your Name"
 */
import "./load-env.ts";
import { create, first, newId, nowIso, Q } from "../src/server/appwrite.ts";
import { DEFAULT_ADDRESSES, validAddress, type AssetId } from "../src/lib/crypto.ts";

const now = nowIso();

for (const [asset, address] of Object.entries(DEFAULT_ADDRESSES) as [AssetId, string][]) {
  if (!validAddress(asset, address)) throw new Error(`${asset} address failed its checksum: ${address}`);
  if (await first("crypto_wallets", [Q.equal("asset", asset), Q.equal("address", address)])) {
    console.log(`wallet already present: ${asset}`);
    continue;
  }
  await create("crypto_wallets", newId(), { asset, address, label: "Company wallet", status: "active", created_by: null, created_at: now });
  console.log(`wallet added: ${asset} ${address}`);
}

console.log("Done.");
process.exit(0);
