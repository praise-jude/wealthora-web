// Test helper (market suite): verifies + funds the buyer accounts, and reports Ada's holding / wallet numbers.
import "./load-env.ts";
import { create, first, listAll, newId, nowIso, Q } from "../src/server/appwrite.ts";

const mode = process.argv[2];
const idOf = async (email: string) => (await first<{ email: string }>("users", [Q.equal("email", email)]))?.$id;

if (mode === "buyers") {
  for (const email of ["buyer1@example.com", "buyer2@example.com"]) {
    const id = await idOf(email);
    if (!id) continue;
    await create("kyc_submissions", newId(), { user_id: id, status: "verified", level: 2, id_type: "NIN", id_last4: "5555", reviewed_at: nowIso(), created_at: nowIso() });
    await create("ledger_entries", newId(), { user_id: id, wallet: "funding", amount: 200_000_000, kind: "deposit", status: "completed", ref: "DEP-" + id.slice(0, 6).toUpperCase(), description: "Test funding", provider: "bank", created_at: nowIso() });
  }
  console.log(JSON.stringify({ ok: true }));
}

if (mode === "state") {
  const email = process.argv[3] ?? "adaeze@wealthora.test";
  const id = (await idOf(email))!;
  const prop = (await first<{ slug: string }>("properties", [Q.equal("slug", "lekki-waterfront-suites")]))!;
  const hs = await listAll<{ units: number; amount: number; current_value: number; status: string; property_id: string }>("investments", [Q.equal("user_id", id), Q.equal("property_id", prop.$id), Q.equal("status", "active")]);
  const ledger = await listAll<{ amount: number; wallet: string; status: string }>("ledger_entries", [Q.equal("user_id", id), Q.equal("wallet", "funding")]);
  const funding = ledger.filter((l) => l.status === "completed" || (l.amount < 0 && l.status !== "failed")).reduce((s, l) => s + l.amount, 0);
  const listings = await listAll<{ units: number; status: string }>("listings", [Q.equal("seller_id", id)]);
  const big = [...hs].sort((a, b) => b.units - a.units)[0];
  console.log(JSON.stringify({ holdings: hs.length, units: hs.reduce((s, h) => s + h.units, 0), amount: hs.reduce((s, h) => s + h.amount, 0), value: hs.reduce((s, h) => s + h.current_value, 0), investment: big?.$id, bigUnits: big?.units, funding, openListed: listings.filter((l) => l.status === "open").reduce((s, l) => s + l.units, 0) }));
}
process.exit(0);
