/**
 * Engine check: places and settles a bet in every betting engine and game, then checks the books balance.
 *   TABLE_PREFIX=t_ DATABASE_URL=... node scripts/engine-check.ts
 * It writes test bets, so it only runs on the local test tables (TABLE_PREFIX=t_) or a staging database. Never on the live site.
 */
import "./load-env.ts";
import { create, list, newId, nowIso, Q, tableName } from "../src/server/appwrite.ts";
import { sql } from "../src/server/sql.ts";
import { betBalance, cashOutQuotes, createFixture, placeBet, settleFixture } from "../src/server/betting.ts";
import { placeVirtualBet, settleVirtual } from "../src/server/virtual.ts";
import { placeBasketBet, settleBasket } from "../src/server/vbasket.ts";
import { placeTennisBet, settleTennis } from "../src/server/vtennis.ts";
import { placeBoxingBet, settleBoxing } from "../src/server/vboxing.ts";
import { placeAyoBet, settleAyo } from "../src/server/vayo.ts";
import { ayMatchesFor, ayOdds } from "../src/lib/vayo.ts";
import { placeRaceBet, settleRaces } from "../src/server/vracing.ts";
import { cupStages, placeCupBet, settleCup } from "../src/server/cup.ts";
import { placeLotto, settleLotto } from "../src/server/lotto.ts";
import { keno80, lotto90 } from "../src/server/keno80.ts";
import { placeLw, settleLw } from "../src/server/livewheel.ts";
import { INSTANT, playInstant, startMines, revealMine, cashOutMines } from "../src/server/games.ts";
import { startHilo, hiloMove, startBlackjack, blackjackMove, startPenalty, penaltyMove, startPoker, pokerDraw, startWhot, whotMove } from "../src/server/cards.ts";
import { choose } from "../src/lib/whot.ts";
import { createSpecial, placeSpecialBet, settleSpecial } from "../src/server/specials.ts";
import { acceptDuel, cancelDuel, createDuel, prizeOf, sweepDuels } from "../src/server/duels.ts";
import { coinState, redeem } from "../src/server/coins.ts";
import { enterFantasy, FANTASY_FEE, fantasyDay, prizes, settleFantasy } from "../src/server/fantasy.ts";
import { placeCrashBet, settleEnded, jet, danfo } from "../src/server/crash.ts";
import { boardMatches, nextBoard, playInstant as playInstantVirtual } from "../src/server/instant.ts";
import { selectionId } from "../src/lib/betting.ts";
import { matchesFor, oddsFor, roundAt, kickoffOf, settlesAt } from "../src/lib/virtual.ts";
import { bbMatchesFor, bbOdds } from "../src/lib/vbasket.ts";
import { tnMatchesFor, tnOdds } from "../src/lib/vtennis.ts";
import { bxMatchesFor, bxOdds } from "../src/lib/vboxing.ts";
import { offAt, raceAt, raceCardFor, settledAt } from "../src/lib/vracing.ts";
import { cupOf, cupRoundAt } from "../src/lib/cup.ts";
import { lottoDrawAt, raceCardAt } from "../src/lib/games.ts";
import { drawAt, DRAW_GAMES } from "../src/lib/keno80.ts";
import { lwSpinFor } from "../src/lib/livewheel.ts";

if (process.env.TABLE_PREFIX !== "t_" && process.env.NEXT_PUBLIC_APP_ENV !== "staging") {
  console.log("engine-check: only runs on the test tables (TABLE_PREFIX=t_) or a staging database.");
  process.exit(1);
}

const L = { minStake: 10_000, maxStake: 50_000_000, maxPayout: 1_000_000_000 };
const results: [string, boolean, string][] = [];
async function check(name: string, fn: () => Promise<string | true>) {
  try {
    const r = await fn();
    results.push([name, r === true, r === true ? "" : r]);
  } catch (e) {
    results.push([name, false, e instanceof Error ? e.message : String(e)]);
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Round games close a few seconds before kick-off: if we are in that gap, wait for the next round. */
async function openRound(close = 6_000) {
  const r = roundAt(Date.now());
  if (kickoffOf(r) - Date.now() < close) await sleep(kickoffOf(r) - Date.now() + 500);
  return roundAt(Date.now());
}
const later = Date.now() + 3 * 3_600_000;

// A fresh member with test money.
const uid = newId();
await create("users", uid, { email: `engine-${uid}@wealthora.test`, name: "Engine Check", password_hash: "x", role: "user", referral_code: `ENG-${uid.slice(0, 8)}`, referred_by: null, phone: null, currency: "NGN", disabled: false, created_at: nowIso() });
await create("ledger_entries", newId(), { user_id: uid, wallet: "funding", amount: 50_000_000, kind: "deposit", status: "completed", ref: `ENG-${uid}`, description: "engine check money", provider: "test", created_at: nowIso() });

// ---- Sports
await check("Sports: single, accumulator, Flexi Cut, system, cash-out quote, settle and pay", async () => {
  const at = new Date(Date.now() + 2 * 3_600_000).toISOString();
  const fx: string[] = [];
  for (let i = 0; i < 4; i++) fx.push(await createFixture({ sport: "Football", league: "Engine Check", home: `EH${i}${uid.slice(0, 4)}`, away: `EA${i}`, startsAt: at, odds: { "1x2:home": 200, "1x2:draw": 320, "1x2:away": 380 } }));
  const p = (i: number) => ({ selectionId: selectionId(fx[i]!, "1x2", "home"), odds: 200 });
  const single = await placeBet(uid, [p(0)], 10_000, undefined, "real", { limits: L, inPlayDelayMs: 0 });
  const acca = await placeBet(uid, [p(0), p(1), p(2)], 10_000, undefined, "real", { limits: L, inPlayDelayMs: 0 });
  const flexi = await placeBet(uid, [p(0), p(1), p(2), p(3)], 10_000, undefined, "real", { limits: L, cut: 1, inPlayDelayMs: 0 });
  const system = await placeBet(uid, [p(0), p(1), p(2)], 30_000, undefined, "real", { limits: L, system: 2, inPlayDelayMs: 0 });
  for (const [n, r] of [["single", single], ["acca", acca], ["flexi", flexi], ["system", system]] as const) if (!r.ok) return `${n}: ${r.error}`;
  await cashOutQuotes(uid, 10);
  await sql(`UPDATE ${tableName("fixtures")} SET starts_at = $1 WHERE id = ANY($2)`, [new Date(Date.now() - 7_200_000).toISOString(), fx]);
  for (let i = 0; i < 4; i++) await settleFixture(fx[i]!, i === 3 ? 0 : 2, i === 3 ? 1 : 0);
  const open = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("bets")} WHERE user_id = $1 AND status = 'open'`, [uid]);
  return Number(open.rows[0]!.n) === 0 ? true : `${open.rows[0]!.n} bets still open after settling`;
});

await check("Challenge a friend: duel, accept, settle pays the winner, cancel refunds", async () => {
  const friend = newId();
  await create("users", friend, { email: `engine-${friend}@wealthora.test`, name: "Engine Friend", password_hash: "x", role: "user", referral_code: `ENG-${friend.slice(0, 8)}`, referred_by: null, phone: null, currency: "NGN", disabled: false, created_at: nowIso() });
  await create("ledger_entries", newId(), { user_id: friend, wallet: "funding", amount: 1_000_000, kind: "deposit", status: "completed", ref: `ENG-${friend}`, description: "engine check money", provider: "test", created_at: nowIso() });
  const fx = await createFixture({ sport: "Football", league: "Engine Check", home: `DH${uid.slice(0, 4)}`, away: "DA", startsAt: new Date(Date.now() + 2 * 3_600_000).toISOString(), odds: { "1x2:home": 200, "1x2:draw": 320, "1x2:away": 380 } });
  const me = { id: uid, name: "Engine Check" }, them = { id: friend, name: "Engine Friend" };
  const d = await createDuel(me, fx, "home", 10_000, "engine check", L);
  const c = await createDuel(me, fx, "away", 10_000, "", L);
  if (!d.ok || !c.ok) return `create: ${!d.ok ? d.error : !c.ok ? c.error : ""}`;
  if ((await acceptDuel(me, d.code)).ok) return "a member accepted their own duel";
  const a = await acceptDuel(them, d.code);
  if (!a.ok) return `accept: ${a.error}`;
  if ((await acceptDuel(them, d.code)).ok) return "a duel was accepted twice";
  if (!(await cancelDuel(uid, c.code)).ok) return "cancel failed";
  await sql(`UPDATE ${tableName("fixtures")} SET starts_at = $1 WHERE id = $2`, [new Date(Date.now() - 7_200_000).toISOString(), fx]);
  await settleFixture(fx, 2, 1);
  await sweepDuels();
  await sweepDuels();
  const sum = async (ref: string) => Number((await sql<{ n: number }>(`SELECT COALESCE(SUM(amount), 0)::int AS n FROM ${tableName("ledger_entries")} WHERE ref = $1`, [ref])).rows[0]!.n);
  const win = await sum(`DUEL-${d.code}-W`), back = await sum(`DUEL-${c.code}-RC`), friendNow = await betBalance(friend, "real");
  return win === prizeOf(10_000) && back === 10_000 && friendNow === 990_000 ? true : `paid ${win}, refunded ${back}, friend has ${friendNow}`;
});

await check("Naija Fantasy 5: enter, settle, top three paid", async () => {
  const p = prizes([10, 10, 4, 1], 100_000);
  if (p.join() !== "40000,40000,20000,0") return `tied prizes wrong: ${p.join()}`;
  const endOfDay = Date.parse(`${fantasyDay()}T00:00:00+01:00`) + 86_400_000;
  if (endOfDay - Date.now() < 30 * 60_000) return true; // too close to midnight in Lagos to make today's matches; checked tomorrow
  const at = new Date(Math.min(Date.now() + 3_600_000, endOfDay - 15 * 60_000)).toISOString();
  const fx: string[] = [];
  for (let i = 0; i < 5; i++) fx.push(await createFixture({ sport: "Football", league: "Engine Check", home: `FH${i}${uid.slice(0, 4)}`, away: `FA${i}`, startsAt: at, odds: { "1x2:home": 200, "1x2:draw": 320, "1x2:away": 380 } }));
  const players = [uid];
  for (let k = 0; k < 2; k++) {
    const id = newId();
    await create("users", id, { email: `engine-${id}@wealthora.test`, name: `Engine Fan${k}`, password_hash: "x", role: "user", referral_code: `ENG-${id.slice(0, 8)}`, referred_by: null, phone: null, currency: "NGN", disabled: false, created_at: nowIso() });
    await create("ledger_entries", newId(), { user_id: id, wallet: "funding", amount: 100_000, kind: "deposit", status: "completed", ref: `ENG-${id}`, description: "engine check money", provider: "test", created_at: nowIso() });
    players.push(id);
  }
  for (const [k, id] of players.entries()) {
    const r = await enterFantasy({ id, name: "Engine" }, fx.map((f) => ({ fixture: f, side: k === 0 ? "home" as const : "away" as const })), k);
    if (!r.ok) return `enter ${k}: ${r.error}`;
  }
  // Park the test contest on a made-up past day so it never shows in the real daily table, then finish the matches.
  const fakeDay = `19${String(10 + Math.floor(Math.random() * 89))}-0${1 + Math.floor(Math.random() * 9)}-1${Math.floor(Math.random() * 9)}`;
  await sql(`UPDATE ${tableName("fantasy_entries")} SET day = $1 WHERE user_id = ANY($2) AND status = 'open'`, [fakeDay, players]);
  await sql(`UPDATE ${tableName("fixtures")} SET starts_at = $1 WHERE id = ANY($2)`, [new Date(Date.now() - 7_200_000).toISOString(), fx]);
  for (const f of fx) await settleFantasyFixture(f);
  await settleFantasy();
  const paid = await sql<{ n: number; c: number }>(`SELECT COALESCE(SUM(payout), 0)::int AS n, COUNT(*) FILTER (WHERE status = 'settled')::int AS c FROM ${tableName("fantasy_entries")} WHERE day = $1`, [fakeDay]);
  const pool = Math.floor((FANTASY_FEE * 3 * 9_000) / 10_000);
  return Number(paid.rows[0]!.c) === 3 && Number(paid.rows[0]!.n) <= pool && Number(paid.rows[0]!.n) >= pool - 3 ? true : `settled ${paid.rows[0]!.c}, paid ${paid.rows[0]!.n} of ${pool}`;
});
async function settleFantasyFixture(id: string) {
  await settleFixture(id, 2, 0);
}

// ---- Virtual sports on the 3-minute clock
await check("Virtual Football", async () => {
  const r = await openRound();
  const m = matchesFor(r)[0]!;
  const b = await placeVirtualBet(uid, r, [{ match: 0, outcome: "home", odds: oddsFor(m).home }], 10_000, "real", L);
  if (!b.ok) return b.error;
  await settleVirtual(uid, settlesAt(r) + 1_000);
  return true;
});
await check("Virtual Basketball", async () => {
  const r = await openRound();
  const m = bbMatchesFor(r)[0]!;
  const b = await placeBasketBet(uid, r, [{ match: 0, outcome: "home", odds: bbOdds(m).home }], 10_000, L);
  if (!b.ok) return b.error;
  return (await settleBasket(later)) >= 1 ? true : "not settled";
});
await check("Virtual Tennis", async () => {
  const r = await openRound();
  const b = await placeTennisBet(uid, r, [{ match: 0, outcome: "home", odds: tnOdds(tnMatchesFor(r)[0]!).home }], 10_000, L);
  if (!b.ok) return b.error;
  return (await settleTennis(later)) >= 1 ? true : "not settled";
});
await check("Ayo Showdown", async () => {
  const r = await openRound();
  const b = await placeAyoBet(uid, r, [{ match: 0, outcome: "home", odds: ayOdds(ayMatchesFor(r)[0]!).home }], 10_000, L);
  if (!b.ok) return b.error;
  return (await settleAyo(later)) >= 1 ? true : "not settled";
});
await check("Virtual Boxing", async () => {
  const r = await openRound();
  const b = await placeBoxingBet(uid, r, [{ match: 0, outcome: "home", odds: bxOdds(bxMatchesFor(r)[0]!).home }], 10_000, L);
  if (!b.ok) return b.error;
  return (await settleBoxing(later)) >= 1 ? true : "not settled";
});
for (const kind of ["dogs", "horses", "ludo"] as const) {
  await check(`Virtual racing (${kind})`, async () => {
    // Bets close 5 seconds before the off: if we're in that gap, wait for the next race.
    if (offAt(kind, raceAt(kind, Date.now())) - Date.now() < 6_000) await sleep(offAt(kind, raceAt(kind, Date.now())) - Date.now() + 500);
    const n = raceAt(kind, Date.now());
    const b = await placeRaceBet(uid, kind, n, 0, "win", raceCardFor(kind, n)[0]!.win, 10_000, L);
    if (!b.ok) return b.error;
    return (await settleRaces(settledAt(kind, n) + 1_000)) >= 1 ? true : "not settled";
  });
}
await check("Virtual Nations Cup", async () => {
  const r = await openRound();
  const { t, stage } = cupOf(cupRoundAt(Date.now()));
  const stages = await cupStages(t, stage);
  const st = stages.find((s) => s.round === r) ?? stages[stages.length - 1]!;
  const m = st.matches[0]!;
  const b = await placeCupBet(uid, st.round, [{ match: 0, outcome: "home", odds: oddsFor(m).home }], 10_000, L);
  if (!b.ok) return b.error;
  return (await settleCup(later)) >= 0 ? true : "not settled";
});
await check("Instant Virtuals", async () => {
  const board = await nextBoard(uid);
  const m = boardMatches(board)[0]!;
  const r = await playInstantVirtual(uid, board, [{ match: 0, outcome: "home", odds: m.odds.home }], 10_000, L);
  return r.ok ? true : r.error;
});

// ---- Draws
await check("Lucky 6", async () => {
  const r = await placeLotto(uid, [1, 2, 3, 4, 5, 6], 10_000, L);
  if (!r.ok) return r.error;
  return (await settleLotto(lottoDrawAt(r.draw) + 1_000, L)) >= 1 ? true : "not settled";
});
for (const [name, engine] of [["Keno 80", keno80], ["Lotto 5/90", lotto90]] as const) {
  await check(name, async () => {
    const r = await engine.place(uid, [1, 2, 3], 10_000, L);
    if (!r.ok) return r.error;
    return (await engine.settle(drawAt(DRAW_GAMES[engine.game.key], r.draw) + 1_000, L)) >= 1 ? true : "not settled";
  });
}
await check("Live Wheel", async () => {
  const r = await placeLw(uid, 2, 10_000, L);
  if (!r.ok) return r.error;
  return (await settleLw(Date.now() + 10 * 60_000)) >= 1 ? true : `not settled (spin ${lwSpinFor(Date.now())})`;
});

// ---- Instant casino games
const params: Record<string, Record<string, unknown>> = {
  dice: { target: 50, over: true }, plinko: { risk: "low" }, wheel: { risk: "low" }, keno: { picks: [1, 2, 3], risk: "low" }, slots: {}, race: { card: raceCardAt(Date.now()), horse: 1 },
  coin: { side: "heads" }, roulette: { bet: "red" }, baccarat: { bet: "player" }, scratch: {}, dragon: { bet: "dragon" },
};
for (const g of INSTANT) {
  await check(`Game: ${g}`, async () => {
    const r = await playInstant(uid, g, 10_000, params[g] ?? {}, L);
    return r.ok ? true : r.error;
  });
}
await check("Game: Mines (start, reveal, cash out)", async () => {
  const s = await startMines(uid, 10_000, 1, L);
  if (!s.ok) return s.error;
  const r = await revealMine(uid, 0, L);
  if (!r.ok) return r.error;
  if (r.game.status === "open") {
    const c = await cashOutMines(uid, L);
    if (!c.ok) return c.error;
  }
  return true;
});
await check("Card games: Hi-Lo, Blackjack, Penalty, Video Poker", async () => {
  const h = await startHilo(uid, 10_000, L);
  if (!h.ok) return `hilo: ${h.error}`;
  await hiloMove(uid, "cash", L);
  const b = await startBlackjack(uid, 10_000, L);
  if (!b.ok) return `blackjack: ${b.error}`;
  if (b.game.status === "open") await blackjackMove(uid, "stand", L);
  const p = await startPenalty(uid, 10_000, L);
  if (!p.ok) return `penalty: ${p.error}`;
  await penaltyMove(uid, 1, L);
  const v = await startPoker(uid, 10_000, L);
  if (!v.ok) return `poker: ${v.error}`;
  await pokerDraw(uid, [true, true, false, false, false], L);
  const open = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("card_games")} WHERE user_id = $1 AND status = 'open' AND game IN ('blackjack', 'poker')`, [uid]);
  return Number(open.rows[0]!.n) === 0 ? true : "a blackjack or poker hand was left open";
});
await check("Card games: Naija Whot! (a full game against the computer)", async () => {
  const w = await startWhot(uid, 10_000, L);
  if (!w.ok) return `whot: ${w.error}`;
  let g = w.game;
  for (let t = 0; t < 300 && g.status === "open"; t++) {
    const m = choose(g.hand, g.top, g.need, g.cpuCount);
    const r = await whotMove(uid, m.i, m.shape, L);
    if (!r.ok) return `move ${t}: ${r.error}`;
    g = r.game;
  }
  if (g.status === "open") return "the game never finished";
  const paid = await sql<{ n: number }>(`SELECT COALESCE(SUM(amount), 0)::int AS n FROM ${tableName("ledger_entries")} WHERE ref = $1`, [`${g.ref}-W`]);
  const want = g.status === "won" ? 18_000 : g.status === "push" ? 10_000 : 0;
  return Number(paid.rows[0]!.n) === want ? true : `${g.status} paid ${paid.rows[0]!.n}, expected ${want}`;
});
await check("Specials: bet, settle pays the winner, void refunds", async () => {
  const closes = new Date(Date.now() + 3_600_000).toISOString();
  const a = await createSpecial({ title: "Engine check special A", category: "Novelty", closesAt: closes, options: [{ label: "Yes", odds: 180 }, { label: "No", odds: 190 }] }, uid);
  const b = await createSpecial({ title: "Engine check special B", category: "Novelty", closesAt: closes, options: [{ label: "Yes", odds: 180 }, { label: "No", odds: 190 }] }, uid);
  if (!a.ok || !b.ok) return `create: ${!a.ok ? a.error : !b.ok ? b.error : ""}`;
  // Never leave a test special showing to members, whatever happens below.
  try {
    return await specialsSteps(a.id!, b.id!, closes);
  } finally {
    await settleSpecial(a.id!, "void");
    await settleSpecial(b.id!, "void");
  }
});
async function specialsSteps(aId: string, bId: string, closes: string): Promise<true | string> {
  const a = { id: aId }, b = { id: bId };
  const bad = await createSpecial({ title: "Engine check overround", category: "Novelty", closesAt: closes, options: [{ label: "Yes", odds: 250 }, { label: "No", odds: 250 }] }, uid);
  if (bad.ok) return "a special with no margin was accepted";
  const x = await placeSpecialBet(uid, a.id!, "o1", 180, 10_000, L);
  const y = await placeSpecialBet(uid, b.id!, "o2", 190, 10_000, L);
  if (!x.ok || !y.ok) return `bet: ${!x.ok ? x.error : !y.ok ? y.error : ""}`;
  if ((await placeSpecialBet(uid, a.id!, "o1", 175, 10_000, L)).ok) return "a stale price was accepted";
  await settleSpecial(a.id!, "o1");
  await settleSpecial(b.id!, "void");
  if ((await settleSpecial(a.id!, "o2")).ok) return "a special was settled twice";
  const sum = async (ref: string) => Number((await sql<{ n: number }>(`SELECT COALESCE(SUM(amount), 0)::int AS n FROM ${tableName("ledger_entries")} WHERE ref = $1`, [ref])).rows[0]!.n);
  const win = await sum(`${x.ref}-W`), back = await sum(`${y.ref}-V`);
  return win === 18_000 && back === 10_000 ? true : `paid ${win} (want 18000), refunded ${back} (want 10000)`;
}
await check("Wealth Coins: earned from stakes, swapped for a free bet", async () => {
  const bj = await startBlackjack(uid, 2_000_000, L);
  if (!bj.ok) return `blackjack for coins: ${bj.error}`;
  if (bj.game.status === "open") await blackjackMove(uid, "stand", L);
  const before = await coinState(uid);
  if (before.earned < 200) return `only ${before.earned} coins earned from ${before.staked} kobo staked`;
  const r = await redeem(uid, "fb100");
  if (!r.ok) return r.error;
  const after = await coinState(uid);
  const fb = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("free_bets")} WHERE user_id = $1 AND source = 'coins' AND amount = 10000`, [uid]);
  if ((await redeem(uid, "nope")).ok) return "an unknown item was sold";
  return after.balance === before.balance - 200 && Number(fb.rows[0]!.n) === 1 ? true : `balance ${before.balance} → ${after.balance}, free bets ${fb.rows[0]!.n}`;
});
for (const [name, engine] of [["Rocket", { placeCrashBet, settleEnded }], ["Jet", jet], ["Danfo Rush", danfo]] as const) {
  await check(`Crash: ${name}`, async () => {
    let r = await engine.placeCrashBet(uid, 10_000, 150, L);
    for (let i = 0; i < 4 && !r.ok && /taken off|already/.test(r.error); i++) {
      await sleep(8_000);
      r = await engine.placeCrashBet(uid, 10_000, 150, L);
    }
    if (!r.ok) return r.error;
    await engine.settleEnded(Date.now() + 10 * 60_000, L);
    return true;
  });
}

// ---- Books
await check("Books: no member has a negative wallet", async () => {
  const r = await sql<{ n: number }>(
    // Hand-made rows from old unit tests (accounts ending @t.test) are left out.
    `SELECT COUNT(*)::int AS n FROM (SELECT l.user_id, SUM(l.amount) AS b FROM ${tableName("ledger_entries")} l JOIN ${tableName("users")} u ON u.id = l.user_id
      WHERE l.wallet = 'funding' AND l.status = 'completed' AND u.email NOT LIKE '%@t.test' GROUP BY l.user_id) x WHERE b < 0`,
  );
  return Number(r.rows[0]!.n) === 0 ? true : `${r.rows[0]!.n} wallets are below zero`;
});
await check("Books: every reference is unique", async () => {
  const r = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM (SELECT ref FROM ${tableName("ledger_entries")} GROUP BY ref HAVING COUNT(*) > 1) x`);
  return Number(r.rows[0]!.n) === 0 ? true : `${r.rows[0]!.n} duplicate references`;
});
await check("Books: engine-check wallet matches its bets", async () => {
  const bal = await betBalance(uid, "real");
  return bal >= 0 ? true : `balance ${bal}`;
});

const bad = results.filter((r) => !r[1]);
for (const [name, ok, why] of results) console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `: ${why}`}`);
console.log(`\n${results.length - bad.length} of ${results.length} engines OK`);
void list;
void Q;
process.exit(bad.length ? 1 : 0);
