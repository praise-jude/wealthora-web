/**
 * Specials: markets an admin writes by hand, the kind no feed carries: "Will Osimhen score 2 or more this weekend?", "Who wins
 * BBNaija?", "Super Eagles to qualify?", "Lagos derby: first team to score". Each has 2 to 12 options with fixed prices, a closing
 * time and an optional most-per-bet. Members back one option from their Funding wallet (real money only). An admin settles it by
 * picking the winning option (or voids it, refunding every stake). Each bet pays or refunds once: the ledger rows have fixed ids,
 * and settling can be re-run safely (Auto-repair finishes any bet a crash left open).
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { randomBytes } from "node:crypto";
import { get, isConflict, list, listAll, newId, nowIso, op, Q, transact, update, withLock, type Op, type Row } from "./appwrite.ts";
import { betBalance, type AuditFn } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { DEFAULT_LIMITS, type BetLimits } from "../lib/betting.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export const SPECIAL_CATEGORIES = ["Football", "Super Eagles", "Entertainment", "Politics", "Other sports", "Novelty"] as const;
export type SpOption = { key: string; label: string; odds: number };
type SpecialRow = {
  title: string; category: string; options: string; closes_at: string; status: string; result: string | null; max_stake: number | null;
  created_by: string | null; created_at: string; settled_at: string | null;
};
type BetRow = {
  user_id: string; special_id: string; option: string; label: string; odds: number; stake: number; potential: number;
  status: string; payout: number | null; ref: string; created_at: string; settled_at: string | null;
};
export type Special = {
  id: string; title: string; category: string; options: SpOption[]; closesAt: string; status: string; result: string | null; maxStake: number | null;
  bets?: number; staked?: number;
};

const view = (r: Row<SpecialRow>): Special => ({
  id: r.$id, title: r.title, category: r.category, options: JSON.parse(r.options) as SpOption[], closesAt: r.closes_at, status: r.status, result: r.result, maxStake: r.max_stake,
});

/** Markets taking bets now, soonest closing first. */
export async function openSpecials(now = Date.now()): Promise<Special[]> {
  const rows = await listAll<SpecialRow>("specials", [Q.equal("status", "open"), Q.gt("closes_at", new Date(now).toISOString()), Q.asc("closes_at"), Q.limit(100)]);
  return rows.map(view);
}

/** For Admin → Specials: the latest markets with how many bets and how much is staked on each. */
export async function adminSpecials(): Promise<Special[]> {
  const { rows } = await list<SpecialRow>("specials", [Q.desc("created_at"), Q.limit(60)]);
  const out: Special[] = [];
  for (const r of rows) {
    if (r.title.startsWith("Engine check ")) continue; // made and settled by scripts/engine-check.ts
    const bets = await listAll<BetRow>("sp_bets", [Q.equal("special_id", r.$id), Q.limit(5000)]);
    out.push({ ...view(r), bets: bets.length, staked: bets.reduce((s, b) => s + b.stake, 0) });
  }
  return out;
}

export type SpResult = { ok: true; message: string } | { ok: false; error: string };

export async function createSpecial(
  input: { title: string; category: string; closesAt: string; options: { label: string; odds: number }[]; maxStake?: number | null },
  adminId: string,
): Promise<SpResult & { id?: string }> {
  const title = input.title.trim().slice(0, 120);
  if (title.length < 5) return { ok: false, error: "Write the question (at least 5 characters)." };
  const category = (SPECIAL_CATEGORIES as readonly string[]).includes(input.category) ? input.category : "Other sports";
  const closes = Date.parse(input.closesAt);
  if (!Number.isFinite(closes) || closes < Date.now() + 5 * 60_000) return { ok: false, error: "Betting must close at least 5 minutes from now." };
  if (closes > Date.now() + 365 * 86_400_000) return { ok: false, error: "Betting must close within a year." };
  const opts = input.options.map((o) => ({ label: o.label.trim().slice(0, 80), odds: Math.round(o.odds) })).filter((o) => o.label);
  if (opts.length < 2 || opts.length > 12) return { ok: false, error: "Give 2 to 12 options." };
  if (new Set(opts.map((o) => o.label.toLowerCase())).size !== opts.length) return { ok: false, error: "Two options have the same name." };
  if (opts.some((o) => !Number.isInteger(o.odds) || o.odds < 101 || o.odds > 100_000)) return { ok: false, error: "Every price must be between 1.01 and 1000." };
  // The book must keep a margin: the chances the prices imply have to add up to more than 100%.
  const book = opts.reduce((s, o) => s + 100 / o.odds, 0);
  if (book < 1.02) return { ok: false, error: `These prices give the players an edge (the book is ${(book * 100).toFixed(1)}%). Shorten them so it is at least 102%.` };
  const maxStake = input.maxStake && input.maxStake > 0 ? Math.round(input.maxStake) : null;
  const id = newId();
  await transact([
    op.create("specials", id, {
      title, category, options: JSON.stringify(opts.map((o, i) => ({ key: `o${i + 1}`, ...o }))), closes_at: new Date(closes).toISOString(), status: "open", result: null,
      max_stake: maxStake, created_by: adminId, created_at: nowIso(), settled_at: null,
    }),
  ]);
  return { ok: true, id, message: "Special is live. Members see it under Specials until betting closes." };
}

/** Stop new bets now (for news that changes the market). */
export async function closeSpecialNow(id: string): Promise<boolean> {
  const s = await get<SpecialRow>("specials", id);
  if (!s || s.status !== "open") return false;
  if (Date.parse(s.closes_at) > Date.now()) await update("specials", id, { closes_at: nowIso() });
  return true;
}

export type SpPlaceResult = { ok: true; ref: string; potential: number } | { ok: false; error: string };

export async function placeSpecialBet(userId: string, specialId: string, key: string, odds: number, stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<SpPlaceResult> {
  const s = await get<SpecialRow>("specials", specialId);
  if (!s || s.status !== "open" || Date.parse(s.closes_at) <= Date.now()) return { ok: false, error: "Betting on this special has closed." };
  const opt = (JSON.parse(s.options) as SpOption[]).find((o) => o.key === key);
  if (!opt) return { ok: false, error: "Pick one of the options." };
  if (opt.odds !== odds) return { ok: false, error: "The price has changed. Refresh and try again." };
  const max = Math.min(limits.maxStake, s.max_stake ?? Infinity);
  if (!Number.isInteger(stake) || stake < limits.minStake || stake > max) return { ok: false, error: `Stake ${naira(limits.minStake)} to ${naira(max)} on this special.` };
  const potential = Math.floor((stake * opt.odds) / 100);
  if (potential > limits.maxPayout) return { ok: false, error: `This bet would pay more than the ${naira(limits.maxPayout)} limit. Lower your stake.` };
  const blocked = await rgBetBlock(userId, "real", stake, false);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`funding:${userId}`, async (): Promise<SpPlaceResult> => {
    const balance = await betBalance(userId, "real");
    if (balance < stake) return { ok: false, error: `Your wallet balance is ${naira(balance)}, which is less than this stake.` };
    const id = newId();
    const ref = `SPC-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const what = `Special · ${s.title} · ${opt.label}`;
    const a = audit?.(`placed special bet ${ref} · ${opt.label} @ ${(opt.odds / 100).toFixed(2)} · stake ${naira(stake)}`, ref);
    await transact([
      op.create("ledger_entries", `ps${id}`, { user_id: userId, wallet: "funding", amount: -stake, kind: "bet_stake", status: "completed", ref, description: what.slice(0, 290), provider: "specials", created_at: at }),
      op.create("sp_bets", id, { user_id: userId, special_id: specialId, option: key, label: opt.label, odds: opt.odds, stake, potential, status: "open", payout: null, ref, created_at: at, settled_at: null }),
      ...(a ? [a] : []),
    ]);
    return { ok: true, ref, potential };
  });
}

/** Pay or refund every open bet of a settled or void special. Safe to run again. Returns how many bets it finished. */
export async function settleSpecialBets(id: string): Promise<number> {
  const s = await get<SpecialRow>("specials", id);
  if (!s || s.status === "open") return 0;
  const bets = await listAll<BetRow>("sp_bets", [Q.equal("special_id", id), Q.equal("status", "open"), Q.limit(5000)]);
  let done = 0;
  for (const b of bets) {
    const at = nowIso();
    const ops: Op[] = [];
    if (s.status === "void") {
      ops.push(
        op.update("sp_bets", b.$id, { status: "void", payout: b.stake, settled_at: at }),
        op.create("ledger_entries", `pv${b.$id}`, { user_id: b.user_id, wallet: "funding", amount: b.stake, kind: "bet_refund", status: "completed", ref: `${b.ref}-V`, description: `Special void, stake returned · ${b.ref}`, provider: "specials", created_at: at }),
        op.create("notifications", newId(), { user_id: b.user_id, title: "Special called off", body: `"${s.title}" was voided. ${naira(b.stake)} is back in your wallet.`.slice(0, 500), read_at: null, created_at: at }),
      );
    } else if (b.option === s.result) {
      ops.push(
        op.update("sp_bets", b.$id, { status: "won", payout: b.potential, settled_at: at }),
        op.create("ledger_entries", `pw${b.$id}`, { user_id: b.user_id, wallet: "funding", amount: b.potential, kind: "bet_win", status: "completed", ref: `${b.ref}-W`, description: `Special winnings · ${b.ref}`, provider: "specials", created_at: at }),
        op.create("notifications", newId(), { user_id: b.user_id, title: "Your special won!", body: `${b.label}: ${naira(b.potential)} is in your wallet.`.slice(0, 500), read_at: null, created_at: at }),
      );
    } else ops.push(op.update("sp_bets", b.$id, { status: "lost", payout: 0, settled_at: at }));
    try {
      await transact(ops);
      done++;
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
  }
  return done;
}

/** Admin: settle on the winning option's key, or "void" to refund everyone. Betting must have closed first (or is closed now). */
export async function settleSpecial(id: string, result: string): Promise<SpResult> {
  return withLock(`special:${id}`, async (): Promise<SpResult> => {
    const s = await get<SpecialRow>("specials", id);
    if (!s) return { ok: false, error: "That special wasn't found." };
    if (s.status !== "open") return { ok: false, error: "This special is already settled." };
    const opts = JSON.parse(s.options) as SpOption[];
    const win = opts.find((o) => o.key === result);
    if (result !== "void" && !win) return { ok: false, error: "Pick the winning option." };
    const at = nowIso();
    await update("specials", id, { status: result === "void" ? "void" : "settled", result: result === "void" ? null : result, settled_at: at, closes_at: Date.parse(s.closes_at) > Date.now() ? at : s.closes_at });
    const n = await settleSpecialBets(id);
    return { ok: true, message: result === "void" ? `Voided. ${n} stake${n === 1 ? "" : "s"} refunded.` : `Settled on "${win!.label}". ${n} bet${n === 1 ? "" : "s"} finished.` };
  });
}

/** Auto-repair / housekeeping: finish bets left open on specials that are already settled or void. */
export async function finishSpecials(): Promise<number> {
  const done = await listAll<SpecialRow>("specials", [Q.notEqual("status", "open"), Q.desc("settled_at"), Q.limit(100)]);
  let n = 0;
  for (const s of done) n += await settleSpecialBets(s.$id);
  return n;
}

export type SpBetView = { ref: string; title: string; label: string; odds: number; stake: number; potential: number; status: string; payout: number | null; createdAt: string };

export async function mySpecialBets(userId: string, limit = 20): Promise<SpBetView[]> {
  const { rows } = await list<BetRow>("sp_bets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  const titles = new Map<string, string>();
  for (const id of new Set(rows.map((b) => b.special_id))) titles.set(id, (await get<SpecialRow>("specials", id))?.title ?? "Special");
  return rows.map((b) => ({ ref: b.ref, title: titles.get(b.special_id)!, label: b.label, odds: b.odds, stake: b.stake, potential: b.potential, status: b.status, payout: b.payout, createdAt: b.created_at }));
}
