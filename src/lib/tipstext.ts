/**
 * AI tips as plain, arranged text to copy into a bet slip (any bookmaker): kick-off order, one block per match, the pick in plain
 * words plus the market's usual bookmaker name (1xBet style: W1 / X / W2, 1X / X2 / 12, Total Over 2.5, Both teams to score – Yes),
 * the chance and the odds. Pro tips are marked 💎. Only tips still to play are listed, and the Pro accumulator goes at the end.
 */
export type TextTip = { match: string; league: string; startsAt: string; label: string; market: string; outcome: string; chance: number; odds: number | null; pro: boolean; result: string };

/** The bookmaker name for a market and outcome, e.g. ("ou25","over") → "Total Over 2.5". */
export function bookmakerMarket(market: string, outcome: string): string {
  const ou = /^ou(\d)(\d)$/.exec(market);
  if (ou) return `Total ${outcome === "over" ? "Over" : "Under"} ${ou[1]}.${ou[2]}`;
  if (market === "1x2") return outcome === "home" ? "1X2 – W1 (home win)" : outcome === "away" ? "1X2 – W2 (away win)" : "1X2 – X (draw)";
  if (market === "dc") return `Double chance – ${outcome.toUpperCase()}`;
  if (market === "btts") return `Both teams to score – ${outcome === "yes" ? "Yes" : "No"}`;
  if (market === "dnb") return `Draw no bet – ${outcome === "home" ? "W1" : "W2"}`;
  return "";
}

const odds = (x: number | null) => (x ? (x / 100).toFixed(2) : "");
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" });

export function tipsAsText(day: string, tips: TextTip[], acca?: { legs: TextTip[]; chance: number; odds: number | null } | null): string {
  const date = new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
  const open = tips.filter((t) => t.result === "pending").sort((a, b) => a.startsAt.localeCompare(b.startsAt) || b.chance - a.chance);
  const lines = [`WEALTHORA AI TIPS — ${date.toUpperCase()}`, `Times are Nigeria time (WAT). ${open.length} tip${open.length === 1 ? "" : "s"}.`, ""];
  open.forEach((t, i) => {
    const mk = bookmakerMarket(t.market, t.outcome);
    lines.push(
      `${i + 1}. ${time(t.startsAt)} · ${t.league}${t.pro ? " · 💎 PRO" : ""}`,
      `   ${t.match}`,
      `   Pick: ${t.label}${mk ? `  [${mk}]` : ""}`,
      `   Chance ${Math.round(t.chance / 10)}%${t.odds ? ` · odds about ${odds(t.odds)}` : ""}`,
      `   Fair odds ${(1000 / t.chance).toFixed(2)}: bet only at this price or higher`,
      "",
    );
  });
  if (acca && acca.legs.length) {
    lines.push(`PRO ACCUMULATOR (${acca.legs.length} picks)${acca.odds ? ` · total odds about ${odds(acca.odds)}` : ""} · all win together about ${Math.round(acca.chance * 100)}%`);
    for (const t of acca.legs) {
      const mk = bookmakerMarket(t.market, t.outcome);
      lines.push(`   • ${t.match}: ${t.label}${mk ? ` [${mk}]` : ""}`);
    }
    lines.push("");
  }
  if (!open.length) lines.push("No tips left to play today.", "");
  lines.push("Tip: compare bookmakers and take the best price. On last season's 2,732 matches the same picks lost 4.7% at average odds but only 1.8% at the best odds.", "");
  lines.push("18+ · Predictions, not guarantees. Bet only what you can afford to lose.");
  return lines.join("\n");
}
