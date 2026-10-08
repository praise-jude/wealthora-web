/**
 * Naija Whot! Rules (two players: the member and the computer), as played across Nigeria:
 *  - 54 cards: Circle and Triangle 1–5, 7, 8, 10–14; Cross and Square 1, 2, 3, 5, 7, 10, 11, 13, 14; Star 1–5, 7, 8; five Whot 20s.
 *  - Five cards each; play a card of the same shape or number as the top card. A Whot (20) can be played on anything and names
 *    the shape to follow.
 *  - 1 Hold on: play again. 8 Suspension: the other player misses a turn. 2 Pick two / 5 Pick three: the other player picks
 *    from the market and misses a turn. 14 General market: the other player picks one and misses a turn.
 *  - Can't play? Go to market (pick one); the turn passes.
 *  - First to empty their hand wins. If the market runs out, hands are counted (a Star counts double): the lower total wins, and
 *    an equal count returns the stake.
 * The rules, the computer's play and the deal are pure functions here, so the server and tests share them.
 */
export type Shape = "circle" | "triangle" | "cross" | "square" | "star" | "whot";
export type WCard = { s: Shape; n: number };
export type WState = {
  hand: WCard[]; cpu: WCard[]; market: WCard[]; top: WCard; need: Shape | null;
  /** What happened, newest last (shown on screen). */
  log: string[];
};
export type WOutcome = "win" | "lose" | "push" | null;

export const SHAPES: Exclude<Shape, "whot">[] = ["circle", "triangle", "cross", "square", "star"];
export const WHOT_PAYOUT = 180; // a win pays 1.80x the stake (see the RTP simulation in the tests)

export function newDeck(): WCard[] {
  const d: WCard[] = [];
  for (const s of ["circle", "triangle"] as const) for (const n of [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14]) d.push({ s, n });
  for (const s of ["cross", "square"] as const) for (const n of [1, 2, 3, 5, 7, 10, 11, 13, 14]) d.push({ s, n });
  for (const n of [1, 2, 3, 4, 5, 7, 8]) d.push({ s: "star", n });
  for (let i = 0; i < 5; i++) d.push({ s: "whot", n: 20 });
  return d;
}

export const isSpecial = (c: WCard) => [1, 2, 5, 8, 14, 20].includes(c.n);
export const cardName = (c: WCard) => (c.n === 20 ? "Whot 20" : `${c.s[0]!.toUpperCase()}${c.s.slice(1)} ${c.n}`);
const value = (c: WCard) => (c.s === "star" ? c.n * 2 : c.n);
export const handTotal = (h: WCard[]) => h.reduce((t, c) => t + value(c), 0);

/** Deal from a shuffled deck: 5 cards each, then a plain (non-special) starting card. */
export function deal(shuffled: WCard[]): WState {
  const deck = [...shuffled];
  const hand = deck.splice(0, 5), cpu = deck.splice(0, 5);
  let at = deck.findIndex((c) => !isSpecial(c));
  if (at < 0) at = 0;
  const [top] = deck.splice(at, 1);
  return { hand, cpu, market: deck, top: top!, need: null, log: [`Starting card: ${cardName(top!)}`] };
}

export function canPlay(c: WCard, top: WCard, need: Shape | null): boolean {
  if (c.n === 20) return true;
  if (need) return c.s === need;
  return c.s === top.s || c.n === top.n;
}

type Who = "you" | "cpu";
const other = (w: Who): Who => (w === "you" ? "cpu" : "you");
const handOf = (st: WState, w: Who) => (w === "you" ? st.hand : st.cpu);
const label = (w: Who) => (w === "you" ? "You" : "Computer");

/** Take n cards from the market into w's hand. Returns false if the market ran out first. */
function pick(st: WState, w: Who, n: number): boolean {
  for (let i = 0; i < n; i++) {
    const c = st.market.shift();
    if (!c) return false;
    handOf(st, w).push(c);
  }
  return true;
}

/** When the market runs out: the lower hand count wins. */
function count(st: WState): WOutcome {
  const you = handTotal(st.hand), cpu = handTotal(st.cpu);
  st.log.push(`Market finished. Count: you ${you}, computer ${cpu}.`);
  return you < cpu ? "win" : you > cpu ? "lose" : "push";
}

/**
 * Play card i (or go to market when i is null) for w, apply its effect, and return whose turn it is next (or the outcome).
 * Throws on an illegal move.
 */
function move(st: WState, w: Who, i: number | null, shape: Shape | null): { next: Who } | { outcome: WOutcome } {
  const hand = handOf(st, w);
  if (i === null) {
    if (!pick(st, w, 1)) return { outcome: count(st) };
    st.log.push(`${label(w)} went to market.`);
    return { next: other(w) };
  }
  const c = hand[i];
  if (!c || !canPlay(c, st.top, st.need)) throw new Error("That card can't be played on this one.");
  hand.splice(i, 1);
  st.top = c;
  st.need = null;
  let note = `${label(w)} played ${cardName(c)}`;
  let next: Who = other(w);
  if (c.n === 20) {
    st.need = shape && shape !== "whot" ? shape : bestShape(hand);
    note += `: I need ${st.need}!`;
  } else if (c.n === 1) {
    note += ": hold on";
    next = w;
  } else if (c.n === 8) {
    note += ": suspension";
    next = w;
  } else if (c.n === 2 || c.n === 5 || c.n === 14) {
    const k = c.n === 2 ? 2 : c.n === 5 ? 3 : 1;
    note += c.n === 14 ? ": general market" : `: pick ${k === 2 ? "two" : "three"}`;
    st.log.push(note);
    if (!hand.length) return { outcome: w === "you" ? "win" : "lose" };
    if (!pick(st, other(w), k)) return { outcome: count(st) };
    return { next: w };
  }
  st.log.push(note);
  if (!hand.length) return { outcome: w === "you" ? "win" : "lose" };
  return { next };
}

/** The shape most of a hand holds (what a Whot should ask for). */
export function bestShape(hand: WCard[]): Exclude<Shape, "whot"> {
  const counts = SHAPES.map((s) => [s, hand.filter((c) => c.s === s).length] as const);
  return counts.sort((a, b) => b[1] - a[1])[0]![0];
}

/** The computer's choice (also used for the "AI vs AI" payout check): attack when the other side is close, save Whots. */
export function choose(hand: WCard[], top: WCard, need: Shape | null, otherCount: number): { i: number | null; shape: Shape | null } {
  const ok = hand.map((c, i) => ({ c, i })).filter(({ c }) => canPlay(c, top, need));
  if (!ok.length) return { i: null, shape: null };
  const score = ({ c }: { c: WCard }) => {
    if (c.n === 20) return hand.length === 1 ? 100 : -50; // keep Whot for when nothing else plays
    let s = 0;
    if ([2, 5, 14, 8].includes(c.n)) s += otherCount <= 3 ? 40 : 10;
    if (c.n === 1) s += 15;
    s += hand.filter((h) => h.s === c.s).length * 3; // stay in a shape we hold
    s += c.n / 2; // shed high cards (they count against us)
    return s;
  };
  const best = ok.sort((a, b) => score(b) - score(a))[0]!;
  return { i: best.i, shape: best.c.n === 20 ? bestShape(hand.filter((_, k) => k !== best.i)) : null };
}

/** Play the computer's turns until it's the member's turn again or the game ends. */
export function cpuPlays(st: WState): WOutcome {
  for (let guard = 0; guard < 200; guard++) {
    const m = choose(st.cpu, st.top, st.need, st.hand.length);
    const r = move(st, "cpu", m.i, m.shape);
    if ("outcome" in r) return r.outcome;
    if (r.next === "you") return null;
  }
  return count(st);
}

/** The member's move: card i (with a shape for a Whot) or market (null). Then the computer plays. */
export function playerMove(st: WState, i: number | null, shape: Shape | null): WOutcome {
  if (i !== null && !st.hand[i]) throw new Error("Pick a card from your hand.");
  const r = move(st, "you", i, shape);
  if ("outcome" in r) return r.outcome;
  if (r.next === "you") return null;
  return cpuPlays(st);
}

/** Can the member play anything (otherwise they must go to market)? */
export const playable = (st: WState) => st.hand.map((c) => canPlay(c, st.top, st.need));
