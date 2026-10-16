/**
 * How a team looks on the sportsbook: a country flag (national teams, and each league's country) and, for clubs, a jersey in
 * the club's own colours. Flags are the MIT-licensed country-flag-icons SVGs in /public/flags (one small file each, loaded only
 * when shown). Club crests are trademarks, so we draw a plain jersey instead. Safe to use in the browser.
 */

/** League → flag file (ISO 3166 code, or EU for European competitions). */
const LEAGUE_FLAG: [RegExp, string][] = [
  [/premier league|championship|fa cup|efl/i, "GB-ENG"],
  [/la liga|laliga|copa del rey/i, "ES"],
  [/serie a|coppa italia/i, "IT"],
  [/bundesliga|dfb/i, "DE"],
  [/ligue 1|coupe de france/i, "FR"],
  [/eredivisie/i, "NL"],
  [/primeira liga|liga portugal/i, "PT"],
  [/scottish|premiership/i, "GB-SCT"],
  [/npfl|nigeria/i, "NG"],
  [/champions league|europa|conference league|euroleague|uefa/i, "EU"],
  [/^nba$|^nhl$|^nfl$|mls/i, "US"],
];
export function leagueFlag(league: string): string | null {
  for (const [re, code] of LEAGUE_FLAG) if (re.test(league)) return code;
  return null;
}

/** Country names (as feeds write them) → flag file, for national teams. */
const NAMES: Record<string, string> = {
  england: "GB-ENG", scotland: "GB-SCT", wales: "GB-WLS", "northern ireland": "GB-NIR", "ivory coast": "CI", "cote d'ivoire": "CI", "côte d'ivoire": "CI",
  "dr congo": "CD", "congo dr": "CD", "cape verde": "CV", "cabo verde": "CV", usa: "US", "united states": "US", "south korea": "KR", "korea republic": "KR",
  "north korea": "KP", turkey: "TR", türkiye: "TR", "czech republic": "CZ", czechia: "CZ", russia: "RU", iran: "IR", "bosnia and herzegovina": "BA",
  "republic of ireland": "IE", ireland: "IE", holland: "NL", "the gambia": "GM", gambia: "GM", eswatini: "SZ", "guinea-bissau": "GW", "equatorial guinea": "GQ",
};
let byName: Map<string, string> | null = null;
function names(): Map<string, string> {
  if (byName) return byName;
  byName = new Map(Object.entries(NAMES));
  try {
    const dn = new Intl.DisplayNames(["en"], { type: "region" });
    for (let a = 65; a <= 90; a++)
      for (let b = 65; b <= 90; b++) {
        const code = String.fromCharCode(a, b);
        const n = dn.of(code);
        if (n && n !== code && !byName.has(n.toLowerCase())) byName.set(n.toLowerCase(), code);
      }
  } catch {
    // Older browsers without Intl.DisplayNames: the hand-written names above still work.
  }
  return byName;
}
/** The flag of a national team ("Nigeria", "Ivory Coast", "England U21"), or null for a club. */
export function nationFlag(team: string): string | null {
  const t = team.toLowerCase().replace(/\s+(u\d{2}|women|w)$/i, "").trim();
  return names().get(t) ?? null;
}

/** Colour names football-data.org uses for club colours ("Red / White", "Navy Blue / Sky Blue") → hex. */
const COLOURS: Record<string, string> = {
  red: "#d32f2f", white: "#f5f5f5", black: "#1c1c1c", blue: "#1565c0", "royal blue": "#1e40af", "navy blue": "#1a237e", navy: "#1a237e", "dark blue": "#0d2c6b",
  "sky blue": "#5fb4e8", "light blue": "#7cc4ef", yellow: "#fdd835", gold: "#c9a227", amber: "#ffb300", orange: "#f57c00", green: "#2e7d32", "dark green": "#1b5e20",
  claret: "#7b1e3a", maroon: "#7a1f2b", burgundy: "#7a1f2b", garnet: "#8b1e2f", purple: "#6a1b9a", violet: "#7e57c2", pink: "#ec407a", grey: "#9e9e9e", gray: "#9e9e9e",
  silver: "#bdbdbd", brown: "#6d4c41", "blue-white": "#1565c0", celeste: "#7cc4ef", granate: "#8b1e2f", azul: "#1565c0", blanco: "#f5f5f5", rojo: "#d32f2f",
};
/** "Red / White" → ["#d32f2f", "#f5f5f5"], or null when no colour is recognised. */
export function parseClubColours(s: string | null | undefined): [string, string] | null {
  if (!s) return null;
  const parts = s.split(/\s*[/,&]\s*|\s+and\s+/i).map((p) => COLOURS[p.trim().toLowerCase()]).filter((x): x is string => Boolean(x));
  if (!parts.length) return null;
  return [parts[0]!, parts[1] ?? (parts[0] === COLOURS.white ? COLOURS.black! : COLOURS.white!)];
}

const PALETTE: [string, string][] = [
  ["#d32f2f", "#f5f5f5"], ["#1565c0", "#f5f5f5"], ["#2e7d32", "#fdd835"], ["#1c1c1c", "#f57c00"], ["#6a1b9a", "#fdd835"], ["#f57c00", "#1a237e"],
  ["#7b1e3a", "#5fb4e8"], ["#00838f", "#f5f5f5"], ["#fdd835", "#1c1c1c"], ["#1a237e", "#d32f2f"], ["#f5f5f5", "#d32f2f"], ["#455a64", "#ffb300"],
];
/** Colours for a team we have no club colours for: fixed per name, so a team always wears the same jersey. */
export function fallbackKit(name: string): [string, string] {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length]!;
}
