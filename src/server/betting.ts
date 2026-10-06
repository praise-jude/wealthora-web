/**
 * The sportsbook engine: demo balance, placing bets, settling and voiding fixtures.
 * Server actions call these after checking who is asking; nothing here trusts the browser.
 *
 * Plain TypeScript with explicit .ts imports (like appwrite.ts) so it runs inside Next.js and from Node scripts/tests.
 * Never import this from a client component.
 *
 * Money safety:
 *  - Stakes and winnings are rows in play_entries (demo money), written in ONE transaction with the bet they belong to.
 *  - A member's bets are serialised by a lock on their balance, so the same balance can't be spent twice.
 *  - A bet is paid by a row with a fixed id (bw + bet id), so it can never be paid twice, even if settlement is re-run.
 *  - Bets are only taken BEFORE kick-off and fixtures are only settled AFTER kick-off, so nobody can bet on a known result.
 */
import { randomBytes } from "node:crypto";
import { create, get, getMany, isConflict, list, listAll, newId, nowIso, op, Q, tableName, transact, withLock, type Op, type Row } from "./appwrite.ts";
import { sql } from "./sql.ts";
import {
  betOutcome, combinedOdds, K, MARKETS, MAX_LEGS, MAX_PAYOUT, MAX_STAKE, MIN_STAKE, payoutFor, pickLabel, PLAY_GRANT, resolveOutcome, selectionId, type LegResult,
} from "../lib/betting.ts";

export type FixtureRow = {
  sport: string; league: string; home: string; away: string; starts_at: string; status: string;
  home_score: number | null; away_score: number | null; featured: boolean | null; settled_at: string | null; created_at: string;
};
export type SelectionRow = { fixture_id: string; market: string; outcome: string; odds: number; status: string };
/** Which money a bet uses: "demo" = play money (play_entries), "real" = the member's Funding wallet (ledger_entries). */
export type BetMode = "demo" | "real";
export type BetRow = { wallet: string | null; user_id: string; ref: string; stake: number; odds: number; potential: number; legs: number; status: string; payout: number | null; settled_at: string | null; created_at: string };
export type LegRow = { bet_id: string; user_id: string; fixture_id: string; selection_id: string; market: string; outcome: string; label: string; odds: number; status: string; created_at: string };

/** Lets the caller attach an audit-log row to the same transaction (the web app passes auditOp). */
export type AuditFn = (action: string, target: string) => Op | null;
const noAudit: AuditFn = () => null;
const naira = (kobo: number) => `₦${(kobo / K).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

// ---------- Demo balance ----------

/** Give a member their starting demo balance, once (fixed row id). */
export async function ensurePlayGrant(userId: string): Promise<void> {
  if (await get("play_entries", `pg${userId}`)) return;
  try {
    await create("play_entries", `pg${userId}`, { user_id: userId, amount: PLAY_GRANT, kind: "grant", ref: "DEMO-START", description: "Starting demo balance", created_at: nowIso() });
  } catch (e) {
    if (!isConflict(e)) throw e;
  }
}

export async function playBalance(userId: string): Promise<number> {
  await ensurePlayGrant(userId);
  const r = await sql<{ n: number }>(`SELECT COALESCE(SUM(amount), 0)::bigint AS n FROM ${tableName("play_entries")} WHERE user_id = $1`, [userId]);
  return Number(r.rows[0]?.n ?? 0);
}

/**
 * Real Funding-wallet balance in kobo. Same rule as the rest of the app (queries/dashboard.ts fundingFrom):
 * completed entries, plus money already held for a withdrawal that is pending or processing.
 */
export async function realBalance(userId: string): Promise<number> {
  const r = await sql<{ n: number }>(
    `SELECT COALESCE(SUM(amount), 0)::bigint AS n FROM ${tableName("ledger_entries")}
     WHERE user_id = $1 AND wallet = 'funding' AND (status = 'completed' OR (amount < 0 AND status IN ('pending', 'processing')))`,
    [userId],
  );
  return Number(r.rows[0]?.n ?? 0);
}

export const betBalance = (userId: string, mode: BetMode) => (mode === "real" ? realBalance(userId) : playBalance(userId));
const modeOf = (bet: { wallet: string | null }): BetMode => (bet.wallet === "real" ? "real" : "demo");

// ---------- Placing a bet ----------

export type Pick = { selectionId: string; odds: number };
export type PlaceResult = { ok: true; ref: string; potential: number } | { ok: false; error: string; oddsChanged?: boolean };

export async function placeBet(userId: string, picks: Pick[], stake: number, audit: AuditFn = noAudit, mode: BetMode = "demo"): Promise<PlaceResult> {
  const real = mode === "real";
  if (!Array.isArray(picks) || picks.length < 1) return { ok: false, error: "Add at least one pick to your slip." };
  if (picks.length > MAX_LEGS) return { ok: false, error: `A bet can have at most ${MAX_LEGS} picks.` };
  const ids = picks.map((p) => String(p.selectionId));
  if (new Set(ids).size !== ids.length) return { ok: false, error: "The same pick is on your slip twice." };
  if (!Number.isInteger(stake) || stake < MIN_STAKE) return { ok: false, error: `The minimum stake is ${naira(MIN_STAKE)}.` };
  if (stake > MAX_STAKE) return { ok: false, error: `The maximum stake is ${naira(MAX_STAKE)}.` };

  // Real money shares the lock withdrawals use, so a bet and a withdrawal can never spend the same balance.
  return withLock(real ? `funding:${userId}` : `play:${userId}`, async (): Promise<PlaceResult> => {
    const sels = await getMany<SelectionRow>("selections", ids);
    if (sels.size !== ids.length) return { ok: false, error: "One of your picks is no longer offered. Remove it and try again." };
    const fixtures = await getMany<FixtureRow>("fixtures", [...sels.values()].map((s) => s.fixture_id));
    const now = Date.now();
    const seen = new Set<string>();
    const legs: { sel: Row<SelectionRow>; label: string }[] = [];
    let changed = false;
    for (const p of picks) {
      const sel = sels.get(String(p.selectionId))!;
      const f = fixtures.get(sel.fixture_id);
      if (!f) return { ok: false, error: "One of your picks is no longer offered. Remove it and try again." };
      const name = `${f.home} v ${f.away}`;
      if (f.status !== "open" || sel.status !== "open") return { ok: false, error: `Betting is closed for ${name}. Remove it and try again.` };
      if (new Date(f.starts_at).getTime() <= now) return { ok: false, error: `${name} has already started. Remove it and try again.` };
      if (seen.has(sel.fixture_id)) return { ok: false, error: `You can only have one pick per match (${name}).` };
      seen.add(sel.fixture_id);
      if (sel.odds !== p.odds) changed = true;
      legs.push({ sel, label: `${name}: ${pickLabel(sel.market, sel.outcome, f.home, f.away)}` });
    }
    if (changed) return { ok: false, oddsChanged: true, error: "The odds changed while you were choosing. Check the new odds and place the bet again." };

    const odds = legs.map((l) => l.sel.odds);
    const potential = payoutFor(stake, odds);
    if (potential >= MAX_PAYOUT) {
      return { ok: false, error: `This bet would pay more than the ${naira(MAX_PAYOUT)} limit. Lower your stake or remove a pick.` };
    }
    const balance = await betBalance(userId, mode);
    if (balance < stake) return { ok: false, error: real ? `Your wallet balance is ${naira(balance)}, which is less than this stake. Add funds first.` : `Your demo balance is ${naira(balance)}, which is less than this stake.` };

    const betId = newId();
    const ref = `BET-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const auditRow = audit(`placed bet ${ref} · ${legs.length} pick${legs.length > 1 ? "s" : ""} · stake ${naira(stake)}${real ? "" : " (demo)"}`, ref);
    const what = (legs.length > 1 ? `Accumulator, ${legs.length} picks` : legs[0]!.label).slice(0, 280);
    await transact([
      real
        ? op.create("ledger_entries", newId(), { user_id: userId, wallet: "funding", amount: -stake, kind: "bet_stake", status: "completed", ref, description: `Bet · ${what}`, provider: null, created_at: at })
        : op.create("play_entries", newId(), { user_id: userId, amount: -stake, kind: "stake", ref, description: what, created_at: at }),
      op.create("bets", betId, { wallet: mode, user_id: userId, ref, stake, odds: combinedOdds(odds), potential, legs: legs.length, status: "open", payout: null, settled_at: null, created_at: at }),
      ...legs.map((l) =>
        op.create("bet_legs", newId(), {
          bet_id: betId, user_id: userId, fixture_id: l.sel.fixture_id, selection_id: l.sel.$id, market: l.sel.market, outcome: l.sel.outcome,
          label: l.label.slice(0, 250), odds: l.sel.odds, status: "open", created_at: at,
        }),
      ),
      ...(auditRow ? [auditRow] : []),
    ]);
    return { ok: true, ref, potential };
  });
}

// ---------- Fixtures (admin) ----------

export type NewFixture = { sport: string; league: string; home: string; away: string; startsAt: string; odds: Record<string, number>; createdBy?: string | null };

/** Create a fixture and its prices. `odds` keys are "market:outcome" (e.g. "1x2:home"); markets without all prices are skipped. */
export async function createFixture(f: NewFixture, audit: AuditFn = noAudit): Promise<string> {
  const id = newId();
  const ops: Op[] = [
    op.create("fixtures", id, {
      sport: f.sport, league: f.league, home: f.home, away: f.away, starts_at: f.startsAt, status: "open", home_score: null, away_score: null,
      featured: false, created_by: f.createdBy ?? null, settled_at: null, created_at: nowIso(),
    }),
  ];
  for (const m of MARKETS) {
    if (!m.outcomes.every((o) => f.odds[`${m.key}:${o.key}`])) continue;
    for (const o of m.outcomes) ops.push(op.create("selections", selectionId(id, m.key, o.key), { fixture_id: id, market: m.key, outcome: o.key, odds: f.odds[`${m.key}:${o.key}`], status: "open" }));
  }
  const a = audit(`created fixture ${f.home} v ${f.away} (${f.league})`, id);
  if (a) ops.push(a);
  await transact(ops);
  return id;
}

export type AdminResult = { ok: true; message: string } | { ok: false; error: string };

/** Change prices on a fixture that is still taking bets. Bets already placed keep the odds they were placed at. */
export async function updateOdds(fixtureId: string, odds: Record<string, number>, audit: AuditFn = noAudit): Promise<AdminResult> {
  return withLock(`fixture:${fixtureId}`, async (): Promise<AdminResult> => {
    const f = await get<FixtureRow>("fixtures", fixtureId);
    if (!f) return { ok: false, error: "That fixture no longer exists." };
    if (f.status !== "open" && f.status !== "closed") return { ok: false, error: "This fixture is finished, so its odds can't change." };
    const current = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fixtureId)]);
    const ops: Op[] = [];
    const notes: string[] = [];
    for (const s of current) {
      const next = odds[`${s.market}:${s.outcome}`];
      if (next && next !== s.odds) {
        ops.push(op.update("selections", s.$id, { odds: next }));
        notes.push(`${s.market} ${s.outcome} ${(s.odds / 100).toFixed(2)} → ${(next / 100).toFixed(2)}`);
      }
    }
    if (ops.length === 0) return { ok: true, message: "Nothing changed." };
    const a = audit(`changed odds on ${f.home} v ${f.away}: ${notes.join("; ")}`.slice(0, 900), fixtureId);
    if (a) ops.push(a);
    await transact(ops);
    return { ok: true, message: "Odds updated. Bets already placed keep their old odds." };
  });
}

/** Stop or resume taking bets on a fixture. */
export async function setBetting(fixtureId: string, open: boolean, audit: AuditFn = noAudit): Promise<AdminResult> {
  return withLock(`fixture:${fixtureId}`, async (): Promise<AdminResult> => {
    const f = await get<FixtureRow>("fixtures", fixtureId);
    if (!f) return { ok: false, error: "That fixture no longer exists." };
    if (f.status !== "open" && f.status !== "closed") return { ok: false, error: "This fixture is already finished." };
    const a = audit(`${open ? "reopened" : "closed"} betting on ${f.home} v ${f.away}`, fixtureId);
    await transact([op.update("fixtures", fixtureId, { status: open ? "open" : "closed" }), ...(a ? [a] : [])]);
    return { ok: true, message: open ? "Betting is open again." : "Betting is closed." };
  });
}

// ---------- Settlement ----------

/** Decide one leg, and finish its bet if that leg decides it. Locked per bet so two fixtures settling at once can't trip over an accumulator. */
async function settleLeg(leg: Row<LegRow>, result: LegResult): Promise<"paid" | "lost" | "refunded" | "waiting"> {
  return withLock(`bet:${leg.bet_id}`, async () => {
    const bet = await get<BetRow>("bets", leg.bet_id);
    const legs = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", leg.bet_id)]);
    const mine = legs.find((l) => l.$id === leg.$id);
    if (!bet || !mine) return "waiting";
    const ops: Op[] = [];
    if (mine.status === "open") ops.push(op.update("bet_legs", mine.$id, { status: result }));
    const after = legs.map((l) => ({ odds: l.odds, status: l.$id === mine.$id && mine.status === "open" ? result : l.status }));
    const outcome = bet.status === "open" ? betOutcome(bet.stake, after) : null;
    let state: "paid" | "lost" | "refunded" | "waiting" = "waiting";
    if (outcome) {
      const at = nowIso();
      ops.push(op.update("bets", leg.bet_id, { status: outcome.status, payout: outcome.payout, settled_at: at }));
      const real = modeOf(bet) === "real";
      if (outcome.payout > 0) {
        // Fixed id: this bet can only ever be paid once. It is paid into the same kind of money it was staked from.
        const description = outcome.status === "void" ? `Stake returned · ${bet.ref}` : `Winnings · ${bet.ref}`;
        ops.push(
          real
            ? op.create("ledger_entries", `bw${leg.bet_id}`, {
                user_id: bet.user_id, wallet: "funding", amount: outcome.payout, kind: outcome.status === "void" ? "bet_refund" : "bet_win", status: "completed",
                ref: `${bet.ref}-W`, description, provider: null, created_at: at,
              })
            : op.create("play_entries", `bw${leg.bet_id}`, { user_id: bet.user_id, amount: outcome.payout, kind: outcome.status === "void" ? "refund" : "win", ref: `${bet.ref}-W`, description, created_at: at }),
        );
      }
      ops.push(op.create("notifications", newId(), {
        user_id: bet.user_id,
        title: outcome.status === "won" ? "Your bet won" : outcome.status === "void" ? "Bet cancelled, stake returned" : "Your bet lost",
        body: outcome.status === "lost" ? `Bet ${bet.ref} did not win.` : real ? `${naira(outcome.payout)} was added to your wallet for bet ${bet.ref}.` : `${naira(outcome.payout)} (demo) was added to your demo balance for bet ${bet.ref}.`,
        read_at: null, created_at: at,
      }));
      state = outcome.status === "won" ? "paid" : outcome.status === "void" ? "refunded" : "lost";
    }
    if (ops.length === 0) return "waiting";
    try {
      await transact(ops);
    } catch (e) {
      // The fixed payout id already exists: this bet was settled by an earlier run. Nothing more to do.
      if (isConflict(e)) return "waiting";
      throw e;
    }
    return state;
  });
}

async function sweepLegs(fixtureId: string, decide: (leg: Row<LegRow>) => LegResult) {
  const open = await listAll<LegRow>("bet_legs", [Q.equal("fixture_id", fixtureId), Q.equal("status", "open")]);
  const tally = { legs: open.length, paid: 0, lost: 0, refunded: 0 };
  for (const leg of open) {
    const r = await settleLeg(leg, decide(leg));
    if (r !== "waiting") tally[r]++;
  }
  return tally;
}

/**
 * Enter the final score and pay out. Safe to run again with the same score (it only finishes whatever is still open),
 * so a crash halfway through loses nothing. A different score on an already-settled fixture is refused.
 */
export async function settleFixture(fixtureId: string, home: number, away: number, audit: AuditFn = noAudit): Promise<AdminResult> {
  if (!Number.isInteger(home) || !Number.isInteger(away) || home < 0 || away < 0 || home > 999 || away > 999) return { ok: false, error: "Enter the final score as two whole numbers." };
  return withLock(`fixture:${fixtureId}`, async (): Promise<AdminResult> => {
    const f = await get<FixtureRow>("fixtures", fixtureId);
    if (!f) return { ok: false, error: "That fixture no longer exists." };
    if (f.status === "void") return { ok: false, error: "This fixture was cancelled and its stakes were returned." };
    if (new Date(f.starts_at).getTime() > Date.now()) return { ok: false, error: "This match hasn't kicked off yet, so it can't have a result." };
    if (f.status === "settled") {
      if (f.home_score !== home || f.away_score !== away) return { ok: false, error: `This fixture was already settled at ${f.home_score}–${f.away_score} and bets were paid on that score.` };
    } else {
      const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fixtureId)]);
      const a = audit(`settled ${f.home} v ${f.away} at ${home}–${away}`, fixtureId);
      await transact([
        op.update("fixtures", fixtureId, { status: "settled", home_score: home, away_score: away, settled_at: nowIso() }),
        ...sels.map((s) => op.update("selections", s.$id, { status: resolveOutcome(s.market, s.outcome, home, away) })),
        ...(a ? [a] : []),
      ]);
    }
    const t = await sweepLegs(fixtureId, (leg) => resolveOutcome(leg.market, leg.outcome, home, away));
    return { ok: true, message: `Settled at ${home}–${away}. ${t.legs} pick${t.legs === 1 ? "" : "s"} decided: ${t.paid} bet${t.paid === 1 ? "" : "s"} paid, ${t.lost} lost, ${t.refunded} refunded.` };
  });
}

/** Cancel a fixture (postponed, abandoned). Its picks become void: singles are refunded, accumulators carry on without it. */
export async function voidFixture(fixtureId: string, audit: AuditFn = noAudit): Promise<AdminResult> {
  return withLock(`fixture:${fixtureId}`, async (): Promise<AdminResult> => {
    const f = await get<FixtureRow>("fixtures", fixtureId);
    if (!f) return { ok: false, error: "That fixture no longer exists." };
    if (f.status === "settled") return { ok: false, error: "This fixture was already settled and paid." };
    if (f.status !== "void") {
      const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fixtureId)]);
      const a = audit(`cancelled fixture ${f.home} v ${f.away} (stakes returned)`, fixtureId);
      await transact([op.update("fixtures", fixtureId, { status: "void", settled_at: nowIso() }), ...sels.map((s) => op.update("selections", s.$id, { status: "void" })), ...(a ? [a] : [])]);
    }
    const t = await sweepLegs(fixtureId, () => "void");
    return { ok: true, message: `Cancelled. ${t.legs} pick${t.legs === 1 ? "" : "s"} made void, ${t.refunded} bet${t.refunded === 1 ? "" : "s"} refunded.` };
  });
}

/** Finish a settlement or cancellation that stopped halfway (for example the server restarted). Pays nothing twice. */
export async function finishSettlement(fixtureId: string): Promise<AdminResult> {
  const f = await get<FixtureRow>("fixtures", fixtureId);
  if (!f) return { ok: false, error: "That fixture no longer exists." };
  if (f.status === "void") return voidFixture(fixtureId);
  if (f.status === "settled" && f.home_score !== null && f.away_score !== null) return settleFixture(fixtureId, f.home_score, f.away_score);
  return { ok: false, error: "This fixture hasn't been settled yet." };
}

/** Demo fixtures (made-up teams in "Demo …" leagues) still open. They must be cancelled before real money is switched on. */
export async function openDemoFixtures(): Promise<Row<FixtureRow>[]> {
  const rows = await listAll<FixtureRow>("fixtures", [Q.equal("status", ["open", "closed"])]);
  return rows.filter((f) => f.league.startsWith("Demo "));
}

/** What the house would owe if every open real-money bet won. Shown to admins. */
export async function realExposure(): Promise<{ bets: number; staked: number; potential: number }> {
  const r = await sql<{ bets: number; staked: number; potential: number }>(
    `SELECT COUNT(*)::bigint AS bets, COALESCE(SUM(stake), 0)::bigint AS staked, COALESCE(SUM(potential), 0)::bigint AS potential FROM ${tableName("bets")} WHERE status = 'open' AND wallet = 'real'`,
  );
  const x = r.rows[0];
  return { bets: Number(x?.bets ?? 0), staked: Number(x?.staked ?? 0), potential: Number(x?.potential ?? 0) };
}

// ---------- Reads ----------

export type FixtureView = {
  id: string; sport: string; league: string; home: string; away: string; startsAt: string; status: string; homeScore: number | null; awayScore: number | null;
  prices: Record<string, { id: string; odds: number; status: string }>;
};

async function withPrices(rows: Row<FixtureRow>[]): Promise<FixtureView[]> {
  const sels = rows.length ? await listAll<SelectionRow>("selections", [Q.equal("fixture_id", rows.map((r) => r.$id))]) : [];
  return rows.map((f) => ({
    id: f.$id, sport: f.sport, league: f.league, home: f.home, away: f.away, startsAt: f.starts_at, status: f.status, homeScore: f.home_score, awayScore: f.away_score,
    prices: Object.fromEntries(sels.filter((s) => s.fixture_id === f.$id).map((s) => [`${s.market}:${s.outcome}`, { id: s.$id, odds: s.odds, status: s.status }])),
  }));
}

/** Fixtures members can bet on right now: open and not yet started, soonest first. */
export async function listOpenFixtures(): Promise<FixtureView[]> {
  const { rows } = await list<FixtureRow>("fixtures", [Q.equal("status", "open"), Q.gt("starts_at", nowIso()), Q.asc("starts_at"), Q.limit(100)]);
  return withPrices(rows);
}

export async function listFixturesAdmin(): Promise<(FixtureView & { openLegs: number; started: boolean })[]> {
  const { rows } = await list<FixtureRow>("fixtures", [Q.desc("starts_at"), Q.limit(200)]);
  const views = await withPrices(rows);
  if (!views.length) return [];
  const r = await sql<{ fixture_id: string; n: number }>(
    `SELECT fixture_id, COUNT(*)::bigint AS n FROM ${tableName("bet_legs")} WHERE status = 'open' AND fixture_id = ANY($1) GROUP BY fixture_id`,
    [views.map((v) => v.id)],
  );
  const open = new Map(r.rows.map((x) => [x.fixture_id, Number(x.n)]));
  const now = Date.now();
  return views.map((v) => ({ ...v, openLegs: open.get(v.id) ?? 0, started: new Date(v.startsAt).getTime() <= now }));
}

export type BetView = { mode: BetMode; id: string; ref: string; stake: number; odds: number; potential: number; status: string; payout: number | null; createdAt: string; legs: { label: string; odds: number; status: string }[] };

export async function listBets(userId: string, limit = 50): Promise<BetView[]> {
  const { rows } = await list<BetRow>("bets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  const legs = rows.length ? await listAll<LegRow>("bet_legs", [Q.equal("bet_id", rows.map((b) => b.$id)), Q.asc("created_at")]) : [];
  return rows.map((b) => ({
    mode: modeOf(b), id: b.$id, ref: b.ref, stake: b.stake, odds: b.odds, potential: b.potential, status: b.status, payout: b.payout, createdAt: b.created_at,
    legs: legs.filter((l) => l.bet_id === b.$id).map((l) => ({ label: l.label, odds: l.odds, status: l.status })),
  }));
}
