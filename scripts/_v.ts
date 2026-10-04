// Test helper (revaluation suite): prints the state of one property's holdings, or fakes an interrupted revaluation.
import "./load-env.ts";
import { create, first, listAll, newId, nowIso, Q } from "../src/server/appwrite.ts";

const mode = process.argv[2];
const prop = (await first<{ slug: string }>("properties", [Q.equal("slug", "lekki-waterfront-suites")]))!;
const ada = (await first<{ email: string }>("users", [Q.equal("email", "adaeze@wealthora.test")]))!;
const hs = await listAll<{ user_id: string; current_value: number; valuation_id?: string | null }>("investments", [Q.equal("property_id", prop.$id), Q.equal("status", "active")]);

if (mode === "state") {
  const mine = hs.filter((h) => h.user_id === ada.$id);
  console.log(JSON.stringify({ property: prop.$id, count: hs.length, total: hs.reduce((s, h) => s + h.current_value, 0), ada: mine.reduce((s, h) => s + h.current_value, 0), stamped: hs.filter((h) => h.valuation_id).length }));
}
if (mode === "stopped") {
  // a revaluation that stopped half way: the row says "applying" and no holding carries its stamp yet
  const id = newId();
  await create("valuations", id, { property_id: prop.$id, bps: 100, reason: "Interrupted test revaluation", applied_by: "x", status: "applying", holdings: hs.length, total_before: hs.reduce((s, h) => s + h.current_value, 0), total_after: 0, created_at: nowIso() });
  console.log(JSON.stringify({ valuation: id }));
}
process.exit(0);
