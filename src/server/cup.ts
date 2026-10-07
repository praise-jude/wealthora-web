/**
 * Virtual Nations Cup bets: real money only, on the stage now taking bets (1X2 and over/under 2.5, singles or accumulators).
 * Match results come from the virtual-games secret (HMAC per cup, stage and match) and are only revealed at kick-off; a level
 * knockout match goes to penalties for who advances (bets are settled on the 90 minutes).
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { createHmac, randomBytes } from "node:crypto";
import { isConflict, list, listAll, newId, nowIso, op, Q, transact, withLock, type Op, type Row } from "./appwrite.ts";
import { betBalance, type AuditFn } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { secret } from "./virtual.ts";
import { combinedOdds, DEFAULT_LIMITS, rawPayout, type BetLimits } from "../lib/betting.ts";
import { cupOf, stageMatches, STAGES, type CupResult } from "../lib/cup.ts";
import { kickoffOf, oddsFor, rng, settlesAt, simulate, vPickLabel, vWon, type VMatch, type VOdds } from "../lib/virtual.ts";

const OUTCOMES: (keyof VOdds)[] = ["home", "draw", "away", "over", "under"];
const CLOSE_EARLY_MS = 5_000;
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** Results of stage s of cup t (null before its kick-off). */
async function stageResults(t: number, s: number, matches: VMatch[], now: number): Promise<CupResult[] | null> {
  const r = t * 6 + s;
  if (now < kickoffOf(r)) return null;
  const sec = await secret();
  return matches.map((m, i) => {
    const rand = rng(createHmac("sha256", sec).update(`cup:${t}:${s}:${i}`).digest().readUInt32BE(0));
    const res: CupResult = simulate(m, rand);
    if (s >= 3 && res.home === res.away) {
      // Penalties: five each, then sudden death.
      let ph = 0, pa = 0;
      for (let k = 0; k < 5; k++) { if (rand() < 0.75) ph++; if (rand() < 0.75) pa++; }
      while (ph === pa) { if (rand() < 0.75) ph++; if (rand() < 0.75) pa++; }
      res.pens = { home: ph, away: pa };
    }
    return res;
  });
}

export type CupStage = { t: number; stage: number; label: string; round: number; matches: VMatch[]; results: CupResult[] | null };

/** Every stage of cup t up to and including `upTo`, with results for those already kicked off. */
export async function cupStages(t: number, upTo: number, now = Date.now()): Promise<CupStage[]> {
  const out: CupStage[] = [];
  const earlier: CupResult[][] = [];
  for (let s = 0; s <= upTo; s++) {
    const matches = stageMatches(t, s, earlier);
    const results = matches.length ? await stageResults(t, s, matches, now) : null;
    out.push({ t, stage: s, label: STAGES[s]!, round: t * 6 + s, matches, results });
    if (!results) break;
    earlier.push(results);
  }
  return out;
}

type BetRow = { user_id: string; round: number; picks: string; stake: number; odds: number; potential: number; status: string; payout: number | null; ref: string; created_at: string; settled_at: string | null };
type CPick = { match: number; outcome: keyof VOdds; odds: number };

export async function placeCupBet(userId: string, round: number, picks: { match: number; outcome: string; odds: number }[], stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<{ ok: true; ref: string } | { ok: false; error: string }> {
  const now = Date.now();
  if (now >= kickoffOf(round) - CLOSE_EARLY_MS || now < kickoffOf(round - 1)) return { ok: false, error: "Betting on that stage has closed. The next one is open now." };
  const { t, stage } = cupOf(round);
  const stages = await cupStages(t, stage, now);
  const matches = stages[stage]?.matches ?? [];
  if (!matches.length) return { ok: false, error: "These matches aren't ready yet. Refresh in a moment." };
  if (!Array.isArray(picks) || picks.length < 1 || picks.length > 8) return { ok: false, error: "Add 1 to 8 picks." };
  const seen = new Set<number>();
  const clean: CPick[] = [];
  for (const p of picks) {
    const m = matches[p.match];
    if (!m || !OUTCOMES.includes(p.outcome as keyof VOdds)) return { ok: false, error: "One of your picks isn't offered." };
    if (seen.has(p.match)) return { ok: false, error: `Only one pick per match (${m.home} v ${m.away}).` };
    seen.add(p.match);
    const odds = oddsFor(m)[p.outcome as keyof VOdds];
    if (odds !== p.odds) return { ok: false, error: "The odds on your slip are out of date. Refresh and try again." };
    clean.push({ match: p.match, outcome: p.outcome as keyof VOdds, odds });
  }
  if (!Number.isInteger(stake) || stake < limits.minStake || stake > limits.maxStake) return { ok: false, error: `Stake ${naira(limits.minStake)} to ${naira(limits.maxStake)}.` };
  const potential = rawPayout(stake, clean.map((p) => p.odds));
  if (potential > limits.maxPayout) return { ok: false, error: `This bet would pay more than the ${naira(limits.maxPayout)} limit. Lower your stake or remove a pick.` };
  const blocked = await rgBetBlock(userId, "real", stake, false);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`funding:${userId}`, async () => {
    const balance = await betBalance(userId, "real");
    if (balance < stake) return { ok: false as const, error: `Your wallet balance is ${naira(balance)}, which is less than this stake.` };
    const id = newId();
    const ref = `VNC-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const what = clean.length > 1 ? `Nations Cup accumulator, ${clean.length} picks` : `Nations Cup · ${vPickLabel(clean[0]!.outcome, matches[clean[0]!.match]!)}`;
    const a = audit?.(`placed Nations Cup bet ${ref} · ${STAGES[stage]} · stake ${naira(stake)}`, ref);
    await transact([
      op.create("ledger_entries", `ns${id}`, { user_id: userId, wallet: "funding", amount: -stake, kind: "vbet_stake", status: "completed", ref, description: what.slice(0, 290), provider: "virtual", created_at: at }),
      op.create("cup_bets", id, { user_id: userId, round, picks: JSON.stringify(clean), stake, odds: combinedOdds(clean.map((p) => p.odds)), potential, status: "open", payout: null, ref, created_at: at, settled_at: null }),
      ...(a ? [a] : []),
    ]);
    return { ok: true as const, ref };
  });
}

/** Settle open Nations Cup bets (anyone's) whose matches have finished. */
export async function settleCup(now = Date.now()): Promise<number> {
  const open = await listAll<BetRow>("cup_bets", [Q.equal("status", "open"), Q.limit(300)]);
  let done = 0;
  for (const b of open) {
    if (now < settlesAt(b.round)) continue;
    const { t, stage } = cupOf(b.round);
    const res = (await cupStages(t, stage, now))[stage]?.results;
    if (!res) continue;
    const won = (JSON.parse(b.picks) as CPick[]).every((p) => vWon(p.outcome, res[p.match]!));
    const at = nowIso();
    const ops: Op[] = [op.update("cup_bets", b.$id, { status: won ? "won" : "lost", payout: won ? b.potential : 0, settled_at: at })];
    if (won) {
      ops.push(
        op.create("ledger_entries", `nw${b.$id}`, { user_id: b.user_id, wallet: "funding", amount: b.potential, kind: "vbet_win", status: "completed", ref: `${b.ref}-W`, description: `Nations Cup winnings · ${b.ref}`, provider: "virtual", created_at: at }),
        op.create("notifications", newId(), { user_id: b.user_id, title: "Your Nations Cup bet won!", body: `${b.ref} paid ${naira(b.potential)} into your wallet.`, read_at: null, created_at: at }),
      );
    }
    try {
      await transact(ops);
      done++;
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
  }
  return done;
}

export type CupBetView = { ref: string; stage: string; stake: number; odds: number; potential: number; status: string; payout: number | null; createdAt: string; picks: { label: string; match: string; odds: number; won: boolean | null }[] };

export async function myCupBets(userId: string, limit = 15): Promise<CupBetView[]> {
  const { rows } = await list<BetRow>("cup_bets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  const now = Date.now();
  return Promise.all(
    rows.map(async (b: Row<BetRow>) => {
      const { t, stage } = cupOf(b.round);
      const st = (await cupStages(t, stage, now))[stage];
      const done = now >= settlesAt(b.round) ? st?.results : null;
      return {
        ref: b.ref, stage: STAGES[stage]!, stake: b.stake, odds: b.odds, potential: b.potential, status: b.status, payout: b.payout, createdAt: b.created_at,
        picks: (JSON.parse(b.picks) as CPick[]).map((p) => {
          const m = st!.matches[p.match]!;
          const r = done?.[p.match];
          return { label: vPickLabel(p.outcome, m), match: `${m.home} v ${m.away}${r ? ` · ${r.home}–${r.away}` : ""}`, odds: p.odds, won: r ? vWon(p.outcome, r) : null };
        }),
      };
    }),
  );
}
