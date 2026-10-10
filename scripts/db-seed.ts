/**
 * Load demo data into Appwrite. Refuses to run if users already exist (use `npm run db:reset` to start over).
 * The primary demo user's ledger is built so derived balances match the design:
 * funding ₦1,042,840 · investments ₦4,820,500 · rewards ₦49,000 (₦6,500 pending).
 *   npm run db:seed
 */
import "./load-env.ts";
import { bulkCreate, count, newId } from "../src/server/appwrite.ts";
import { hashPassword, UNUSABLE_HASH } from "../src/server/password.ts";
import { DEFAULT_ADDRESSES } from "../src/lib/crypto.ts";
import { minSecondsFor, wordCount } from "../src/lib/rewards.ts";
import { DEMO_ARTICLES } from "./demo-articles.ts";
import { refuseLive } from "./live-guard.ts";

refuseLive("load demo accounts and data");

const K = 100; // kobo per naira
const DEMO_PASSWORD = "Wealthora!2026";

type R = Record<string, unknown> & { $id: string };

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function main() {
  if ((await count("users")) > 0) {
    console.error("The database already has users. Run `npm run db:reset` to wipe and reseed.");
    process.exit(1);
  }
  const rand = rng(20261002);
  const now = Date.now();
  const ago = (days: number, minutes = 0) => new Date(now - days * 86_400_000 - minutes * 60_000).toISOString();
  const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)]!;

  const banks: R[] = [], pairs: R[] = [], bdeps: R[] = [], cdeps: R[] = [], users: R[] = [], kycs: R[] = [], ledger: R[] = [], props: R[] = [], invs: R[] = [], snaps: R[] = [], wds: R[] = [], flags: R[] = [], tickets: R[] = [], notes: R[] = [], audits: R[] = [];
  const usedRefs = new Set<string>();
  let refN = 0;
  const ref = (prefix: string) => {
    for (;;) {
      const r = `${prefix}-${(0x10000 + refN++ * 7919).toString(16).toUpperCase().slice(-5)}`;
      if (!usedRefs.has(r)) return r;
    }
  };
  const take = (r: string) => {
    if (usedRefs.has(r)) throw new Error(`duplicate ref ${r}`);
    usedRefs.add(r);
    return r;
  };

  const userPw = hashPassword(process.env.SEED_USER_PASSWORD || DEMO_PASSWORD);
  const adminPw = hashPassword(process.env.SEED_ADMIN_PASSWORD || DEMO_PASSWORD);

  function user(email: string, name: string, role: string, code: string, created: string, pw: string, referredBy: string | null = null): string {
    const $id = newId();
    users.push({ $id, email, name, password_hash: pw, role, referral_code: code, referred_by: referredBy, currency: "NGN", disabled: false, created_at: created });
    return $id;
  }
  function entry(userId: string, wallet: "funding" | "reward", naira: number, kind: string, status: string, description: string, created: string, r?: string, provider?: string) {
    const prefix = kind === "investment" ? "INV" : kind.startsWith("withdrawal") ? "WHL" : wallet === "reward" ? "RWD" : "DEP";
    ledger.push({
      $id: newId(), user_id: userId, wallet, amount: Math.round(naira * K), kind, status, ref: take(r ?? ref(prefix)),
      description, provider: provider ?? null, created_at: created,
    });
  }
  function kyc(userId: string, status: string, level: number, created: string, reviewer: string | null = null) {
    kycs.push({
      $id: newId(), user_id: userId, status, level, id_type: pick(["NIN", "International passport", "Driver's licence", "BVN"]),
      id_last4: String(1000 + Math.floor(rand() * 9000)), reviewed_by: reviewer, reviewed_at: status === "pending" ? null : created, created_at: created,
    });
  }
  const IMG: Record<string, string> = { "maitama-residences": "/images/property-london.webp", "lekki-waterfront-suites": "/images/property-dubai.webp", "canary-wharf-offices": "/images/property-ankara.webp" };
  function prop(slug: string, name: string, loc: string, type: string, status: string, total: number, sold: number, unitPrice: number, min: number, cur: string, months: number, bps: number, featured: boolean, created: string) {
    const $id = newId();
    props.push({
      $id, slug, name, location: loc, type, status, total_units: total, units_sold: sold, unit_price: unitPrice * K, minimum: min * K, currency: cur,
      period_months: months, target_annual_bps: bps, image_url: IMG[slug] ?? null, featured, created_at: created,
    });
    return $id;
  }
  const inv = (u: string, p: string, units: number, amount: number, value: number, status: string, created: string) =>
    invs.push({ $id: newId(), user_id: u, property_id: p, units, amount: amount * K, current_value: value * K, status, created_at: created });
  const note = (u: string, title: string, body: string, created: string, read: string | null = null) =>
    notes.push({ $id: newId(), user_id: u, title, body, read_at: read, created_at: created });
  const audit = (actor: string | null, label: string, action: string, created: string) =>
    audits.push({ $id: newId(), actor_id: actor, actor_label: label, action, target: null, reason: null, ip: null, created_at: created });

  // ---------- Admin team ----------
  const superAdmin = user("admin@wealthora.test", "Ebuka Obi", "super_admin", "WEALTH-ADM01", ago(400), adminPw);
  const kycAdmin = user("kyc@wealthora.test", "Kemi Musa", "kyc_admin", "WEALTH-ADM02", ago(380), adminPw);
  const investAdmin = user("invest@wealthora.test", "Ade Lawal", "investment_admin", "WEALTH-ADM03", ago(380), adminPw);
  user("finance@wealthora.test", "Tola Adeyemi", "finance_admin", "WEALTH-ADM04", ago(370), adminPw);
  user("support@wealthora.test", "Sade Bello", "support_admin", "WEALTH-ADM05", ago(360), adminPw);

  // ---------- Properties ----------
  const maitama = prop("maitama-residences", "Marylebone Residences", "Marylebone, London, UK", "Residential", "funding", 1288, 876, 25_000, 250_000, "NGN", 24, 1200, true, ago(420));
  const lekki = prop("lekki-waterfront-suites", "Business Bay Waterfront Villas", "Business Bay, Dubai, UAE", "Short-let", "funding", 2000, 820, 10_000, 100_000, "NGN", 36, 1500, true, ago(200));
  prop("canary-wharf-offices", "Çankaya Business Quarter", "Çankaya, Ankara, Türkiye", "Commercial", "opening_soon", 2000, 0, 500, 500, "USD", 60, 800, true, ago(30));
  const gwarinpa = prop("gwarinpa-terraces", "Gwarinpa Terraces", "Abuja", "Residential", "funding", 1500, 640, 10_000, 100_000, "NGN", 24, 1100, false, ago(60));

  // ---------- Primary demo user (design: Adaeze Okafor) ----------
  const ada = user("adaeze@wealthora.test", "Adaeze Okafor", "user", "WEALTH-ADA27", ago(320), userPw);
  kyc(ada, "pending", 1, ago(0, 600));

  entry(ada, "funding", 3_000_000, "deposit", "completed", "Bank transfer deposit", ago(305), undefined, "bank");
  entry(ada, "funding", -2_760_000, "investment", "completed", "Investment · Maitama Residences", ago(300));
  entry(ada, "funding", 2_102_840, "deposit", "completed", "Card deposit · Paystack", ago(155), undefined, "paystack");
  entry(ada, "funding", -1_500_000, "investment", "completed", "Investment · Lekki Waterfront Suites", ago(150));
  entry(ada, "funding", 500_000, "deposit", "completed", "Card deposit · Paystack", ago(0, 40), "DEP-88A21", "paystack");
  entry(ada, "funding", -300_000, "investment", "pending", "Investment · Gwarinpa Terraces", ago(0, 90), "INV-30F92");
  entry(ada, "funding", 812_400, "crypto_deposit", "processing", "USDT deposit · TRC-20", ago(1, 120), "CRY-7C1E0", "crypto");

  entry(ada, "reward", 25_000, "promo", "completed", "Welcome bonus", ago(90));
  entry(ada, "reward", 150, "read", "completed", "Read & Earn reward", ago(3), "RWD-11B04");
  for (let i = 0; i < 39; i++) entry(ada, "reward", 150, "read", "completed", "Read & Earn reward", ago(7 + i * 3));
  entry(ada, "reward", 2_000, "referral", "completed", "Referral reward", ago(5), "RWD-10A77");
  for (let i = 0; i < 8; i++) entry(ada, "reward", 2_000, "referral", "completed", "Referral reward", ago(20 + i * 22));
  entry(ada, "reward", 2_000, "referral", "pending", "Referral reward (awaiting qualifying deposit)", ago(10));
  entry(ada, "reward", 2_000, "referral", "pending", "Referral reward (awaiting qualifying deposit)", ago(12));
  entry(ada, "reward", 2_500, "promo", "pending", "Campaign bonus", ago(14));

  inv(ada, maitama, 120, 2_760_000, 3_000_000, "active", ago(300));
  inv(ada, lekki, 150, 1_500_000, 1_520_500, "active", ago(150));
  inv(ada, gwarinpa, 30, 300_000, 300_000, "awaiting_payment", ago(0, 90));

  // Daily valuation snapshots: each holding grows linearly from cost to today's valuation.
  const holdings = [
    { from: 300, cost: 2_760_000, value: 3_000_000 },
    { from: 150, cost: 1_500_000, value: 1_520_500 },
    { from: 0, cost: 300_000, value: 300_000 },
  ];
  for (let d = 300; d >= 0; d--) {
    let v = 0;
    for (const h of holdings) if (d <= h.from) v += h.cost + (h.value - h.cost) * (1 - d / Math.max(h.from, 1));
    snaps.push({ $id: newId(), user_id: ada, date: ago(d).slice(0, 10), value: Math.round(v * K) });
  }
  note(ada, "Deposit received", "₦500,000 was added to your Funding wallet.", ago(0, 40));
  note(ada, "KYC submitted", "We're reviewing your documents. Usually within 24 hours.", ago(0, 600), ago(0, 500));

  // ---------- Design withdrawal queue users ----------
  const designWithdrawals: [string, string, number, number, string, string, number][] = [
    ["Grace Amadi", "WDR-55179", 2, 62_500, "Bank · Zenith", "Low", 300],
    ["Tunde Bakare", "WDR-55183", 1, 950_000, "Bank · Access", "High", 200],
    ["Fatima Bello", "WDR-55188", 2, 180_000, "USDT · TRC-20", "Low", 120],
    ["Chinedu Eze", "WDR-55190", 2, 2_400_000, "Bank · GTB", "Medium", 45],
  ];
  for (const [name, wref, level, amount, method, risk, mins] of designWithdrawals) {
    const email = name.toLowerCase().replace(" ", ".") + "@example.com";
    const u = user(email, name, "user", "WEALTH-" + name.slice(0, 3).toUpperCase() + String(level) + wref.slice(-2), ago(200), UNUSABLE_HASH);
    kyc(u, "verified", level, ago(180), kycAdmin);
    entry(u, "funding", amount * 1.5, "deposit", "completed", "Bank transfer deposit", ago(40), undefined, "bank");
    entry(u, "funding", -amount, "withdrawal_hold", "completed", `Withdrawal hold · ${wref}`, ago(0, mins));
    wds.push({ $id: newId(), ref: take(wref), user_id: u, amount: amount * K, method, risk, status: "pending_review", created_at: ago(0, mins) });
  }

  // ---------- Background users: activity for admin metrics & money flow ----------
  const first = ["Ngozi", "Emeka", "Bola", "Ifeoma", "Yusuf", "Halima", "Segun", "Amaka", "Kunle", "Zainab", "Obinna", "Funke", "Musa", "Chioma", "Dapo", "Aisha", "Uche", "Bisi", "Ibrahim", "Nkechi"];
  const last = ["Adewale", "Nwosu", "Okonkwo", "Balogun", "Abubakar", "Eze", "Ogunleye", "Danjuma", "Okeke", "Lawal", "Afolabi", "Ibe"];
  const bg: { id: string; verified: boolean; age: number }[] = [];
  for (let i = 0; i < 70; i++) {
    const name = `${pick(first)} ${pick(last)}`;
    const age = 3 + Math.floor(rand() * 380);
    const id = user(`user${i + 1}@example.com`, name, "user", `WEALTH-U${String(i + 1).padStart(3, "0")}`, ago(age), UNUSABLE_HASH, i < 14 ? ada : null);
    // 14 referred by Ada (9 verified). Of the rest, 25 are verified and 31 stay pending (+Ada = 37 pending, minus 0 = see below).
    const verified = i < 14 ? i < 9 : i < 39;
    if (verified) kyc(id, "verified", rand() < 0.6 ? 2 : 1, ago(3 + Math.floor(rand() * 200)), kycAdmin);
    bg.push({ id, verified, age });
  }
  const pendingUsers = bg.filter((b) => !b.verified).slice(0, 36);
  pendingUsers.forEach((b, i) => kyc(b.id, "pending", 1, ago(0, Math.round(1140 - i * 30))));

  const active = bg.filter((b) => b.verified);
  for (const b of active) {
    const depAge = Math.max(1, b.age - 1);
    entry(b.id, "funding", 8_000_000, "deposit", "completed", "Bank transfer deposit", ago(depAge), undefined, "bank");
    if (rand() < 0.75 && depAge > 40) {
      const amount = Math.round(500_000 + rand() * 2_000_000);
      const at = Math.max(31, depAge - 5);
      entry(b.id, "funding", -amount, "investment", "completed", "Investment · property units", ago(at));
      inv(b.id, pick([maitama, lekki, gwarinpa]), Math.round(amount / 10_000), amount, Math.round(amount * (1 + rand() * 0.08)), "active", ago(at));
    }
  }

  // Demo company bank accounts (placeholder numbers; replace with real ones in Admin → Payments). Members are paired to them.
  const acct = (currency: string, bank: string, number: string, name: string, note: string | null = null) => {
    const $id = newId();
    banks.push({ $id, currency, bank_name: bank, account_number: number, account_name: name, note, status: "active", created_by: superAdmin, created_at: ago(30) });
    return $id;
  };
  const ngn1 = acct("NGN", "Demo Bank", "0000000001", "Wealthora Digital Concept Ltd", "Transfers are credited within a few hours on business days.");
  acct("NGN", "Demo Bank", "0000000002", "Wealthora Digital Concept Ltd");
  acct("USD", "Demo Bank", "DEMO00000000USD1", "Wealthora Digital Concept Ltd");
  const pair = (userId: string, accountId: string, currency = "NGN") => pairs.push({ $id: `bp${userId}${currency}`, user_id: userId, currency, account_id: accountId, created_at: ago(2) });
  pair(ada, ngn1);
  pair(active[2]!.id, ngn1);
  bdeps.push({ $id: newId(), user_id: active[2]!.id, currency: "NGN", amount: 750_000 * K, account_id: ngn1, bank_name: "Demo Bank", account_number: "0000000001", sender_name: "Demo Sender", reference: "NIP240000DEMO01", ref_key: "ngn:nip240000demo01", status: "pending_review", created_at: ago(0, 35) });

  // Two crypto deposit claims waiting for an admin to verify (demo).
  const hexStr = (n: number) => Array.from({ length: n }, () => "0123456789abcdef"[Math.floor(rand() * 16)]).join("");
  cdeps.push(
    { $id: newId(), user_id: active[0]!.id, asset: "BTC", amount_text: "0.0124", from_address: "bc1q" + hexStr(34).replace(/[01bio]/g, "q"), tx_hash: hexStr(64), status: "pending_review", created_at: ago(0, 50) },
    { $id: newId(), user_id: active[1]!.id, asset: "USDT_TON", amount_text: "350", from_address: "UQ" + hexStr(46), tx_hash: hexStr(64), status: "pending_review", created_at: ago(0, 130) },
  );

  // 30 days of activity trending upward (drives the Money flow chart).
  for (let d = 29; d >= 0; d--) {
    const growth = 1 + (29 - d) / 14;
    for (let k = 0; k < 3; k++) {
      entry(pick(active).id, "funding", Math.round((150_000 + rand() * 250_000) * growth), "deposit", "completed", pick(["Card deposit · Paystack", "Bank transfer · Flutterwave"]), ago(d, Math.floor(rand() * 600)), undefined, pick(["paystack", "flutterwave"]));
    }
    for (let k = 0; k < 2; k++) {
      const u = pick(active).id;
      const amount = Math.round((120_000 + rand() * 200_000) * growth);
      entry(u, "funding", -amount, "investment", "completed", "Investment · property units", ago(d, Math.floor(rand() * 600)));
      inv(u, pick([maitama, lekki, gwarinpa]), Math.max(1, Math.round(amount / 10_000)), amount, amount, "active", ago(d));
    }
    const u = pick(active).id;
    const amount = Math.round((40_000 + rand() * 80_000) * growth);
    const wref = take(ref("WDR"));
    entry(u, "funding", -amount, "withdrawal_hold", "completed", `Withdrawal hold · ${wref}`, ago(d, 700));
    wds.push({
      $id: newId(), ref: wref, user_id: u, amount: amount * K, method: pick(["Bank · GTB", "Bank · Access", "Bank · UBA", "USDT · TRC-20"]), risk: "Low",
      status: "approved", decided_by: superAdmin, decided_at: ago(d, 500), reason: "Routine payout, checks passed", created_at: ago(d, 700),
    });
  }

  // 8 more pending withdrawals (12 under review in total).
  for (let i = 0; i < 8; i++) {
    const u = pick(active).id;
    const amount = Math.round(500_000 + rand() * 5_500_000);
    const wref = take(`WDR-551${String(60 + i * 2)}`);
    entry(u, "funding", -amount, "withdrawal_hold", "completed", `Withdrawal hold · ${wref}`, ago(1 + i, 30));
    wds.push({ $id: newId(), ref: wref, user_id: u, amount: amount * K, method: pick(["Bank · GTB", "Bank · First Bank", "USDT · TRC-20"]), risk: amount > 2_000_000 ? "Medium" : "Low", status: "pending_review", created_at: ago(1 + i, 30) });
  }

  for (let i = 0; i < 40; i++) entry(pick(active).id, "reward", pick([150, 2_000, 5_000]), pick(["read", "referral", "promo"]), "completed", "Reward credit", ago(Math.floor(rand() * 60)));
  for (let i = 0; i < 4; i++) entry(pick(active).id, "funding", 250_000, "deposit", "failed", "Bank transfer · Flutterwave", ago(i, 200), undefined, "flutterwave");

  // Fraud flags: 3 self-referral, 2 device, 1 crypto. 8 open support tickets.
  const flagList: [string, string][] = [
    ["self_referral", "Referrer and referee share payment card"],
    ["self_referral", "Referrer and referee share phone number"],
    ["self_referral", "Referral chain from same IP range"],
    ["device", "3 accounts sharing device fingerprint"],
    ["device", "Login from new device + password reset"],
    ["crypto", "Deposit from sanctioned-cluster address"],
  ];
  for (const [kind, detail] of flagList) flags.push({ $id: newId(), user_id: pick(bg).id, kind, detail, status: "open", created_at: ago(Math.floor(rand() * 5)) });
  for (let i = 0; i < 8; i++) tickets.push({ $id: newId(), user_id: pick(bg).id, subject: pick(["Deposit not reflecting", "KYC document question", "Withdrawal timing", "Change bank account"]), status: "open", created_at: ago(Math.floor(rand() * 4)) });

  audit(null, "Fraud engine", "flagged 3 accounts sharing device fingerprint", ago(0, 72));
  audit(investAdmin, "A. Lawal (Investment Admin)", "moved Lekki Waterfront Suites to Funding", ago(0, 54));
  audit(superAdmin, "E. Obi (Super Admin)", "changed Read & Earn daily limit 10 → 8 · reason logged", ago(0, 37));
  audit(null, "System", "reversed duplicate webhook PAY-44A1 (idempotency key matched)", ago(0, 21));
  audit(kycAdmin, "K. Musa (KYC Admin)", "approved KYC for USR-20914 · ref KYC-8812", ago(0, 10));

  const plan: [string, R[]][] = [
    ["users", users], ["properties", props], ["kyc_submissions", kycs], ["ledger_entries", ledger], ["investments", invs],
    ["portfolio_snapshots", snaps], ["withdrawals", wds], ["fraud_flags", flags], ["support_tickets", tickets], ["notifications", notes], ["crypto_wallets", Object.entries(DEFAULT_ADDRESSES).map(([asset, address]) => ({ $id: newId(), asset, address, label: "Company wallet", status: "active", created_by: null, created_at: ago(30) }))],
    ["articles", DEMO_ARTICLES.map((a) => ({ $id: newId(), title: a.title, summary: a.summary, body: a.body, points: Number(process.env.READ_DEFAULT_POINTS ?? 8), min_seconds: minSecondsFor(wordCount(a.body)), words: wordCount(a.body), status: "published", publish_on: ago(0).slice(0, 10), created_by: superAdmin, created_at: ago(0), published_at: ago(0) }))],
    ["crypto_deposits", cdeps], ["bank_accounts", banks], ["bank_pairings", pairs], ["bank_deposits", bdeps], ["audit_log", audits],
  ];
  for (const [table, rows] of plan) {
    await bulkCreate(table, rows);
    console.log(`seeded ${table}: ${rows.length}`);
  }
  console.log(`\nDone. Sign in with the demo accounts (password ${process.env.SEED_USER_PASSWORD || DEMO_PASSWORD}). See README.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
