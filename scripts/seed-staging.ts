/**
 * Fill a STAGING (test) copy of the site with test accounts, test money and matches, for security testers.
 * Runs by itself on Vercel builds of the staging site (see predeploy.ts). Never runs on the live site:
 *   - only when NEXT_PUBLIC_APP_ENV=staging and STAGING_PASSWORD (12+ characters) is set, and
 *   - it stops if the database has any account that isn't a test one (…@wealthora.test): a real database always does.
 * Safe to run again: accounts are created once, matches are topped up when fewer than 6 are open.
 *
 * Accounts (all use STAGING_PASSWORD):
 *   pentest-member1@wealthora.test   member, KYC verified, ₦100,000
 *   pentest-member2@wealthora.test   member, not verified, ₦100,000
 *   pentest-agent@wealthora.test     agent, KYC verified, ₦200,000
 *   pentest-support@wealthora.test   limited admin (support role), to test admin permissions
 */
import "./load-env.ts";
import { randomBytes } from "node:crypto";
import { create, first, get, newId, nowIso, Q, update } from "../src/server/appwrite.ts";
import { createFixture } from "../src/server/betting.ts";
import { hashPassword } from "../src/server/password.ts";
import { sql } from "../src/server/sql.ts";
import { tableName } from "../src/server/appwrite.ts";

const stop = (why: string) => {
  console.log(`seed-staging: ${why}`);
  process.exit(0);
};
if (process.env.NEXT_PUBLIC_APP_ENV !== "staging") stop("not a staging build, nothing to do.");
const password = process.env.STAGING_PASSWORD ?? "";
if (password.length < 12) stop("STAGING_PASSWORD (12+ characters) is not set, skipping test accounts.");
const real = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("users")} WHERE email NOT LIKE '%@wealthora.test'`);
if (Number(real.rows[0]?.n ?? 0) > 0) stop("this database has real (non-test) accounts, so it isn't a fresh staging database. Refusing to add test data.");

const at = nowIso();
const accounts: { email: string; name: string; role: string; agent?: boolean; kyc: boolean; money: number; phone: string }[] = [
  { email: "pentest-member1@wealthora.test", name: "Pentest Member One", role: "user", kyc: true, money: 100_000, phone: "+2348000000001" },
  { email: "pentest-member2@wealthora.test", name: "Pentest Member Two", role: "user", kyc: false, money: 100_000, phone: "+2348000000002" },
  { email: "pentest-agent@wealthora.test", name: "Pentest Agent", role: "user", agent: true, kyc: true, money: 200_000, phone: "+2348000000003" },
  { email: "pentest-support@wealthora.test", name: "Pentest Support Admin", role: "support_admin", kyc: false, money: 0, phone: "+2348000000004" },
];
for (const a of accounts) {
  const existing = await first<{ email: string }>("users", [Q.equal("email", a.email)]);
  if (existing) {
    await update("users", existing.$id, { password_hash: hashPassword(password), disabled: false });
    console.log(`seed-staging: ${a.email} already exists (password refreshed).`);
    continue;
  }
  const id = newId();
  await create("users", id, {
    email: a.email, name: a.name, password_hash: hashPassword(password), role: a.role, referral_code: `WEALTH-PT${randomBytes(2).toString("hex").toUpperCase()}`,
    referred_by: null, phone: a.phone, currency: "NGN", disabled: false, created_at: at, ...(a.agent ? { agent: true } : {}),
  });
  if (a.kyc) await create("kyc_submissions", newId(), { user_id: id, status: "verified", level: 2, id_type: "NIN", id_last4: "0000", reviewed_at: at, created_at: at });
  if (a.money) await create("ledger_entries", newId(), { user_id: id, wallet: "funding", amount: a.money * 100, kind: "deposit", status: "completed", ref: `STG-${id.slice(0, 8).toUpperCase()}`, description: "Staging test money", provider: "staging", created_at: at });
  console.log(`seed-staging: created ${a.email}`);
}

// Real-money betting and games on, so testers can try every money path (all of it is test money in this database).
for (const key of ["realBetting", "virtualReal"]) {
  if (await get("settings", key)) await update("settings", key, { value: "true", updated_at: at });
  else await create("settings", key, { value: "true", updated_by: null, updated_at: at }).catch(() => {});
}

// Matches to bet on: top up to 8 open ones over the next week.
const open = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("fixtures")} WHERE status = 'open' AND starts_at > $1`, [new Date().toISOString()]);
const teams = [["Lagos Lions", "Abuja Eagles"], ["Kano Pillars FC", "Enugu Rangers FC"], ["Ibadan Stars", "Port Harcourt Sharks"], ["Benin Royals", "Jos Plateau"], ["Owerri Heartland", "Kaduna United"], ["Ilorin Kwara", "Calabar Rovers"], ["Akure Sunshine", "Warri Wolves"], ["Uyo Akwa", "Makurdi Lobi"]];
for (let i = Number(open.rows[0]?.n ?? 0); i < 8; i++) {
  const [home, away] = teams[i % teams.length]!;
  await createFixture({
    sport: "Football", league: "Staging Test League", home: home!, away: away!, startsAt: new Date(Date.now() + (i + 1) * 20 * 3_600_000).toISOString(),
    odds: { "1x2:home": 190 + i * 10, "1x2:draw": 320, "1x2:away": 380 - i * 10, "ou25:over": 185, "ou25:under": 195, "btts:yes": 170, "btts:no": 205 },
  });
}
console.log("seed-staging: done.");
process.exit(0);
