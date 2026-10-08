/**
 * Group tickets: friends chip in to one bet slip and share what it wins. The organiser picks the matches, sets a target pool and
 * pays the first share; friends join with the ticket's link or code and pay their share from their own wallets (held straight
 * away). When the pool reaches the target the bet is placed under the organiser's account; if the first match is about to start
 * first, whatever has been collected is placed (or refunded if it's below the minimum stake). Winnings are split by share when the
 * bet settles (see settleLeg in betting.ts). Real money only. Every money row has a fixed id, so nothing is paid or refunded twice.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { randomBytes } from "node:crypto";
import { first, get, getMany, isConflict, list, listAll, newId, nowIso, op, Q, tableName, transact, update, withLock, type Op, type Row } from "./appwrite.ts";
import { betBalance, placeBet, takingBets, type AuditFn, type FixtureRow, type SelectionRow } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { sql } from "./sql.ts";
import { boostBps, combinedOdds, MAX_LEGS, pickLabel, potentialFor, type BetLimits } from "../lib/betting.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Joining closes this long before the first match starts, then the ticket is placed. */
const CLOSE_MS = 5 * 60_000;
export const MIN_SHARE = 100 * 100;

type Ticket = {
  owner_id: string; code: string; title: string; picks: string; target: number; pool: number; status: string; bet_id: string | null; bet_ref: string | null;
  deadline: string; created_at: string;
};
type Share = { ticket_id: string; user_id: string; amount: number; created_at: string };
export type GroupRules = { limits: BetLimits; boost: boolean; boostTop: number };
export type GroupResult = { ok: true; code: string; message: string } | { ok: false; error: string };

/** The picks with their fixtures, if every one can still be bet on before kick-off. */
async function openLegs(ids: string[]) {
  const sels = await getMany<SelectionRow>("selections", ids);
  const fixtures = await getMany<FixtureRow>("fixtures", [...sels.values()].map((s) => s.fixture_id));
  const now = Date.now();
  const legs: { id: string; odds: number; label: string; match: string; startsAt: string; fixtureId: string }[] = [];
  for (const id of ids) {
    const s = sels.get(id);
    const f = s ? fixtures.get(s.fixture_id) : undefined;
    if (!s || !f || s.status !== "open" || !takingBets(f, now) || new Date(f.starts_at).getTime() <= now) return null;
    legs.push({ id, odds: s.odds, label: pickLabel(s.market, s.outcome, f.home, f.away, f.sport), match: `${f.home} v ${f.away}`, startsAt: f.starts_at, fixtureId: f.$id });
  }
  return legs;
}

/** Start a group ticket from the organiser's slip, paying the first share. */
export async function createGroup(ownerId: string, selectionIds: string[], title: string, target: number, ownShare: number, rules: GroupRules, audit?: AuditFn): Promise<GroupResult> {
  const ids = [...new Set(selectionIds.map(String))];
  if (ids.length < 1 || ids.length > MAX_LEGS || ids.length !== selectionIds.length) return { ok: false, error: `A group ticket holds 1 to ${MAX_LEGS} different picks.` };
  const legs = await openLegs(ids);
  if (!legs) return { ok: false, error: "A match on your slip has started or closed. Group tickets are for matches that haven't kicked off." };
  if (new Set(legs.map((l) => l.fixtureId)).size !== legs.length) return { ok: false, error: "Only one pick per match." };
  const t = title.trim().replace(/\s+/g, " ").slice(0, 60) || "Our group ticket";
  if (!Number.isInteger(target) || target < rules.limits.minStake || target > rules.limits.maxStake) return { ok: false, error: `The pool target must be between ${naira(rules.limits.minStake)} and ${naira(rules.limits.maxStake)}.` };
  if (potentialFor(target, legs.map((l) => l.odds)) > rules.limits.maxPayout) return { ok: false, error: `With that target the ticket could pay more than the ${naira(rules.limits.maxPayout)} limit. Lower the target or remove a pick.` };
  if (!Number.isInteger(ownShare) || ownShare < MIN_SHARE || ownShare > target) return { ok: false, error: `Your own share must be at least ${naira(MIN_SHARE)} and no more than the target.` };
  const first = Math.min(...legs.map((l) => new Date(l.startsAt).getTime()));
  if (first - CLOSE_MS < Date.now() + 10 * 60_000) return { ok: false, error: "The first match starts too soon. Pick matches that start at least 15 minutes from now, so friends have time to join." };
  const id = newId();
  const code = Array.from(randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
  await transact([
    op.create("group_tickets", id, { owner_id: ownerId, code, title: t, picks: JSON.stringify(ids), target, pool: 0, status: "open", bet_id: null, bet_ref: null, deadline: new Date(first - CLOSE_MS).toISOString(), created_at: nowIso() }),
  ]);
  const joined = await joinGroup(ownerId, code, ownShare, rules, audit);
  if (!joined.ok) {
    await update("group_tickets", id, { status: "cancelled" });
    return joined;
  }
  return { ok: true, code, message: `Group ticket ${code} started with your ${naira(ownShare)}. Share the link so friends can join.` };
}

/** Pay a share into a group ticket. When the pool reaches the target, the ticket is placed. */
export async function joinGroup(userId: string, code: string, amount: number, rules: GroupRules, audit?: AuditFn): Promise<GroupResult> {
  const t = await first<Ticket>("group_tickets", [Q.equal("code", code.trim().toUpperCase())]);
  if (!t) return { ok: false, error: "That group ticket wasn't found." };
  if (!Number.isInteger(amount) || amount < MIN_SHARE) return { ok: false, error: `The smallest share is ${naira(MIN_SHARE)}.` };
  const blocked = await rgBetBlock(userId, "real", amount, false);
  if (blocked) return { ok: false, error: blocked };
  const r = await withLock(`group:${t.$id}`, () =>
    withLock(`funding:${userId}`, async (): Promise<GroupResult> => {
      const now = await get<Ticket>("group_tickets", t.$id);
      if (!now || now.status !== "open") return { ok: false, error: "This group ticket isn't taking shares any more." };
      if (new Date(now.deadline).getTime() <= Date.now()) return { ok: false, error: "Joining has closed: the first match is about to start." };
      if (await get("group_shares", `gs${t.$id}${userId}`)) return { ok: false, error: "You're already in this group ticket." };
      const left = now.target - now.pool;
      if (amount > left) return { ok: false, error: left > 0 ? `Only ${naira(left)} is left to reach the target.` : "This ticket is already full." };
      const balance = await betBalance(userId, "real");
      if (balance < amount) return { ok: false, error: `Your wallet has ${naira(balance)}, which is less than this share. Add funds first.` };
      const at = nowIso();
      const a = audit?.(`joined group ticket ${now.code} with ${naira(amount)}`, now.code);
      try {
        await transact([
          op.create("group_shares", `gs${t.$id}${userId}`, { ticket_id: t.$id, user_id: userId, amount, created_at: at }),
          op.create("ledger_entries", `gj${t.$id}${userId}`, { user_id: userId, wallet: "funding", amount: -amount, kind: "group_stake", status: "completed", ref: `GRP-${now.code}-${userId.slice(0, 6)}`, description: `Group ticket ${now.code} · your share`, provider: null, created_at: at }),
          op.update("group_tickets", t.$id, { pool: now.pool + amount }),
          ...(userId !== now.owner_id ? [op.create("notifications", newId(), { user_id: now.owner_id, title: "Someone joined your group ticket", body: `${naira(amount)} was added to ${now.title} (${now.code}). Pool: ${naira(now.pool + amount)} of ${naira(now.target)}.`, read_at: null, created_at: at })] : []),
          ...(a ? [a] : []),
        ]);
      } catch (e) {
        if (isConflict(e)) return { ok: false, error: "You're already in this group ticket." };
        throw e;
      }
      return { ok: true, code: now.code, message: `You're in! ${naira(amount)} added to the pool.` };
    }),
  );
  if (r.ok) {
    const after = await get<Ticket>("group_tickets", t.$id);
    if (after && after.status === "open" && after.pool >= after.target) await placeGroup(t.$id, rules);
  }
  return r;
}

/** Place a ticket's pool as one bet under the organiser. If it can't be placed (a match closed), everyone is refunded. */
export async function placeGroup(ticketId: string, rules: GroupRules): Promise<{ ok: boolean; message: string }> {
  return withLock(`group:${ticketId}`, async () => {
    const t = await get<Ticket>("group_tickets", ticketId);
    if (!t || t.status !== "open") return { ok: false, message: "This group ticket isn't open." };
    if (t.pool < rules.limits.minStake) return refund(t, `the pool (${naira(t.pool)}) was below the ${naira(rules.limits.minStake)} minimum stake`);
    const ids = JSON.parse(t.picks) as string[];
    const sels = await getMany<SelectionRow>("selections", ids);
    const picks = ids.map((id) => ({ selectionId: id, odds: sels.get(id)?.odds ?? 0 }));
    const r = await placeBet(t.owner_id, picks, t.pool, undefined, "real", { limits: rules.limits, group: { id: t.$id }, boost: rules.boost, boostTop: rules.boostTop, inPlayDelayMs: 0 });
    if (!r.ok) return refund(t, r.error.replace(/\.$/, "").toLowerCase());
    const bet = await first<{ ref: string }>("bets", [Q.equal("ref", r.ref)]);
    const shares = await listAll<Share>("group_shares", [Q.equal("ticket_id", t.$id)]);
    const at = nowIso();
    await transact([
      op.update("group_tickets", t.$id, { status: "placed", bet_id: bet?.$id ?? null, bet_ref: r.ref }),
      ...shares.map((s) => op.create("notifications", newId(), { user_id: s.user_id, title: "Your group ticket is placed", body: `${t.title} (${t.code}) is on: stake ${naira(t.pool)}, pays ${naira(r.potential)} if it wins. Your share: ${naira(s.amount)}.`, read_at: null, created_at: at })),
    ]);
    return { ok: true, message: `Placed: ${r.ref}. Pays ${naira(r.potential)} if it wins.` };
  });
}

/** Give every member their share back (fixed ids: once only). */
async function refund(t: Row<Ticket>, why: string, status = "refunded"): Promise<{ ok: boolean; message: string }> {
  const shares = await listAll<Share>("group_shares", [Q.equal("ticket_id", t.$id)]);
  const at = nowIso();
  const ops: Op[] = [op.update("group_tickets", t.$id, { status })];
  for (const s of shares) {
    ops.push(
      op.create("ledger_entries", `gr${t.$id}${s.user_id}`, { user_id: s.user_id, wallet: "funding", amount: s.amount, kind: "group_refund", status: "completed", ref: `GRR-${t.code}-${s.user_id.slice(0, 6)}`, description: `Group ticket ${t.code} refunded`, provider: null, created_at: at }),
      op.create("notifications", newId(), { user_id: s.user_id, title: "Group ticket refunded", body: `${t.title} (${t.code}) wasn't placed because ${why}. Your ${naira(s.amount)} is back in your wallet.`, read_at: null, created_at: at }),
    );
  }
  try {
    await transact(ops);
  } catch (e) {
    if (!isConflict(e)) throw e;
  }
  return { ok: false, message: `Not placed: ${why}. Everyone was refunded.` };
}

/** The organiser cancels an open ticket (everyone refunded) or places it now with what has been collected. */
export async function ownerAction(userId: string, code: string, action: "place" | "cancel", rules: GroupRules): Promise<{ ok: boolean; message: string }> {
  const t = await first<Ticket>("group_tickets", [Q.equal("code", code.toUpperCase())]);
  if (!t || t.owner_id !== userId) return { ok: false, message: "Only the organiser can do that." };
  if (t.status !== "open") return { ok: false, message: "This group ticket isn't open any more." };
  if (action === "cancel") return withLock(`group:${t.$id}`, async () => refund(t, "the organiser cancelled it", "cancelled"));
  return placeGroup(t.$id, rules);
}

/** Place (or refund) tickets whose joining time is up. Safe to run often. */
export async function sweepGroups(rules: GroupRules): Promise<number> {
  const r = await sql<{ id: string }>(`SELECT id FROM ${tableName("group_tickets")} WHERE status = 'open' AND deadline <= $1 LIMIT 50`, [nowIso()]);
  for (const { id } of r.rows) await placeGroup(id, rules).catch((e) => console.error("[groups] place failed", e));
  return r.rows.length;
}

export type GroupView = {
  id: string; code: string; title: string; status: string; target: number; pool: number; deadline: string; betRef: string | null; owner: string; isOwner: boolean;
  myShare: number; odds: number; potential: number; boostBps: number;
  legs: { label: string; match: string; odds: number; startsAt: string }[];
  members: { name: string; amount: number }[];
};

export async function groupView(code: string, viewerId: string, rules: GroupRules): Promise<GroupView | null> {
  const t = await first<Ticket>("group_tickets", [Q.equal("code", code.trim().toUpperCase())]);
  if (!t) return null;
  const ids = JSON.parse(t.picks) as string[];
  const sels = await getMany<SelectionRow>("selections", ids);
  const fixtures = await getMany<FixtureRow>("fixtures", [...sels.values()].map((s) => s.fixture_id));
  const legs = ids.flatMap((id) => {
    const s = sels.get(id), f = s ? fixtures.get(s.fixture_id) : undefined;
    return s && f ? [{ label: pickLabel(s.market, s.outcome, f.home, f.away, f.sport), match: `${f.home} v ${f.away}`, odds: s.odds, startsAt: f.starts_at }] : [];
  });
  const shares = await listAll<Share>("group_shares", [Q.equal("ticket_id", t.$id), Q.asc("created_at")]);
  const users = await getMany<{ name: string }>("users", [t.owner_id, ...shares.map((s) => s.user_id)]);
  const short = (id: string) => (users.get(id)?.name ?? "Member").split(" ")[0]!;
  const bet = t.bet_id ? await get<{ odds: number; potential: number; boost_bps: number | null }>("bets", t.bet_id) : null;
  const odds = legs.map((l) => l.odds);
  const bps = rules.boost ? boostBps(odds, rules.boostTop) : 0;
  return {
    id: t.$id, code: t.code, title: t.title, status: t.status, target: t.target, pool: t.pool, deadline: t.deadline, betRef: t.bet_ref, owner: short(t.owner_id), isOwner: t.owner_id === viewerId,
    myShare: shares.find((s) => s.user_id === viewerId)?.amount ?? 0,
    odds: bet?.odds ?? combinedOdds(odds),
    potential: bet?.potential ?? potentialFor(t.target, odds, { boosted: bps > 0, boostTop: rules.boostTop }),
    boostBps: bet ? (bet.boost_bps ?? 0) : bps,
    legs, members: shares.map((s) => ({ name: short(s.user_id), amount: s.amount })),
  };
}

export type MyGroup = { code: string; title: string; status: string; pool: number; target: number; myShare: number; betRef: string | null; createdAt: string };
export async function myGroups(userId: string, limit = 10): Promise<MyGroup[]> {
  const { rows } = await list<Share>("group_shares", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  const tickets = await getMany<Ticket>("group_tickets", rows.map((s) => s.ticket_id));
  return rows.flatMap((s) => {
    const t = tickets.get(s.ticket_id);
    return t ? [{ code: t.code, title: t.title, status: t.status, pool: t.pool, target: t.target, myShare: s.amount, betRef: t.bet_ref, createdAt: s.created_at }] : [];
  });
}
