/**
 * Match previews: a short, honest write-up of a football match from the model's own numbers.
 *
 * Nothing here is invented. Every sentence comes from the published chances, the expected goals, the prices and the confidence in
 * the ratings, so the preview can never claim form, injuries or news it does not have. It always says "prediction", never "sure".
 *
 *  - `previewFacts`: the numbers a preview is built from (markets, confidence, rest days), for the UI and the API.
 *  - `writePreview`: the write-up itself, as plain sentences (no AI call, so it works even with the AI switched off).
 *  - `confidenceLabel` / `confidenceNote`: the plain-English confidence badge shown next to a chance.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { fullMarkets, restDays, teamConfidence, type LeagueModel } from "../lib/ratings.ts";

export type ConfidenceLabel = "high" | "medium" | "low";

/** The plain-English confidence badge for a rating confidence (0–1). */
export function confidenceLabel(confidence: number): ConfidenceLabel {
  return confidence >= 0.75 ? "high" : confidence >= 0.35 ? "medium" : "low";
}
export function confidenceNote(label: ConfidenceLabel): string {
  return label === "high"
    ? "Both teams have plenty of recent results behind this."
    : label === "medium"
      ? "One side has a thinner recent record than we would like."
      : "Little recent history for at least one team, so treat this as a rough guide.";
}

/** The chances and context a preview is written from. `chance` = 0–1, `xg` = expected goals. */
export type PreviewFacts = {
  result: { home: number; draw: number; away: number };
  doubleChance: { "1x": number; "12": number; "x2": number };
  btts: { yes: number; no: number };
  totals: { over15: number; over25: number; over35: number };
  teamTotals: { homeOver05: number; awayOver05: number };
  xgHome: number;
  xgAway: number;
  likelyScores: { score: string; chance: number }[];
  confidence: number;
  confidenceLabel: ConfidenceLabel;
  rest: { home: number | null; away: number | null };
  /** True when either side is on a short turnaround (see RESTED_DAYS in lib/ratings.ts). */
  congested: boolean;
};

const pc = (x: number) => `${Math.round(x * 100)}%`;
const side = (r: { home: number; draw: number; away: number }) => (r.home >= r.draw && r.home >= r.away ? "home" : r.away >= r.home && r.away >= r.draw ? "away" : "draw");
const score = (s: string) => s.replace("-", "–");

/** Build the preview facts from expected goals and (optionally) the model's ratings for confidence and rest. */
export function previewFacts(
  goals: { lh: number; la: number },
  model?: LeagueModel | null,
  home?: string,
  away?: string,
  kickoff?: number,
): PreviewFacts {
  const m = fullMarkets(goals);
  const confidence = model && home && away ? teamConfidence(model, home, away) : 0;
  const rest = model && home && away && kickoff ? restDays(model, home, away, kickoff) : { home: null, away: null };
  return {
    result: m.result,
    doubleChance: m.doubleChance,
    btts: m.btts,
    totals: { over15: m.totals.over15, over25: m.totals.over25, over35: m.totals.over35 },
    teamTotals: { homeOver05: m.teamTotals.homeOver05, awayOver05: m.teamTotals.awayOver05 },
    xgHome: goals.lh,
    xgAway: goals.la,
    likelyScores: m.correctScore.slice(0, 3),
    confidence,
    confidenceLabel: confidenceLabel(confidence),
    rest,
    congested: (rest.home != null && rest.home < 6) || (rest.away != null && rest.away < 6),
  };
}

/**
 * The write-up: a few short sentences covering the result, goals and both-teams-to-score, in that order. Each one names its own
 * chance, so the reader sees the uncertainty rather than a flat "prediction". Never uses the words sure, guaranteed, banker or lock.
 */
export function writePreview(f: PreviewFacts, home: string, away: string): string[] {
  const win = side(f.result);
  const who = win === "home" ? home : win === "away" ? away : "a draw";
  const out: string[] = [];
  out.push(`Our model has ${who} as the most likely result: ${pc(f.result.home)} a ${home} win, ${pc(f.result.draw)} a draw, ${pc(f.result.away)} ${away}.`);
  // Double chance is the honest way to say "not X" without over-claiming a side.
  const dc = win === "home" ? f.doubleChance["1x"] : win === "away" ? f.doubleChance["x2"] : null;
  if (dc) out.push(`A double chance (${win === "home" ? "home or draw" : "draw or away"}) covers it at ${pc(dc)}.`);
  out.push(`Expected goals: ${f.xgHome.toFixed(2)}–${f.xgAway.toFixed(2)}, so over 2.5 goals is ${pc(f.totals.over25)} and under 2.5 is ${pc(1 - f.totals.over25)}.`);
  out.push(`Both teams to score: ${pc(f.btts.yes)}. The likeliest scorelines are ${f.likelyScores.map((s) => `${score(s.score)} (${pc(s.chance)})`).join(", ")}.`);
  if (f.rest.home != null && f.rest.away != null) {
    if (f.congested)
      out.push(`${home} have had ${f.rest.home} day${f.rest.home === 1 ? "" : "s"} rest and ${away} ${f.rest.away}, which the model allows for as a short turnaround.`);
    else out.push(`Rest looks even: ${home} ${f.rest.home} day${f.rest.home === 1 ? "" : "s"}, ${away} ${f.rest.away}.`);
  }
  out.push(`${confidenceNote(f.confidenceLabel)} This is a prediction, not a promise — it will be wrong often.`);
  return out;
}

/**
 * The outcomes a member can save for a match, with the chance against each, best first. These are exactly the markets the preview
 * talks about, so what a member ticks is what the model actually said. Used by "Save my prediction" (see components/landing).
 */
export function pickOptions(f: PreviewFacts, home: string, away: string): { market: string; outcome: string; label: string; chance: number }[] {
  const r = f.result;
  return [
    { market: "1x2", outcome: "home", label: `${home} to win`, chance: r.home },
    { market: "1x2", outcome: "draw", label: "Draw", chance: r.draw },
    { market: "1x2", outcome: "away", label: `${away} to win`, chance: r.away },
    { market: "dc", outcome: "1x", label: `${home} or draw`, chance: f.doubleChance["1x"] },
    { market: "dc", outcome: "x2", label: `Draw or ${away}`, chance: f.doubleChance["x2"] },
    { market: "ou25", outcome: "over", label: "Over 2.5 goals", chance: f.totals.over25 },
    { market: "ou25", outcome: "under", label: "Under 2.5 goals", chance: 1 - f.totals.over25 },
    { market: "btts", outcome: "yes", label: "Both teams to score", chance: f.btts.yes },
    { market: "btts", outcome: "no", label: "Not both to score", chance: f.btts.no },
  ].sort((a, b) => b.chance - a.chance);
}
