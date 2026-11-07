/**
 * What a social media picture shows (stored as JSON on each post, drawn by src/server/socialcard.tsx). No club crests or
 * competition logos: they belong to the clubs and organisers, so teams get a badge in their colours with their initials.
 */
export type CardTeam = { name: string };
export type SocialCard =
  | { kind: "live" | "ht" | "ft"; league: string; home: CardTeam; away: CardTeam; score: { home: number; away: number }; minute: string | null; event: string | null }
  | { kind: "fixtures"; day: string; matches: { time: string; league: string; home: string; away: string }[] }
  | { kind: "custom"; title: string; body: string };

/** Kit colours of the clubs fans see most; any other team gets a steady colour from its name. */
const COLOURS: Record<string, [string, string]> = {
  "real madrid": ["#ffffff", "#febe10"], barcelona: ["#a50044", "#004d98"], "atlético": ["#cb3524", "#ffffff"], atleti: ["#cb3524", "#ffffff"],
  arsenal: ["#ef0107", "#ffffff"], chelsea: ["#034694", "#ffffff"], liverpool: ["#c8102e", "#00b2a9"], "man city": ["#6cabdd", "#1c2c5b"],
  "man united": ["#da291c", "#fbe122"], tottenham: ["#132257", "#ffffff"], newcastle: ["#241f20", "#ffffff"], "aston villa": ["#670e36", "#95bfe5"],
  juventus: ["#000000", "#ffffff"], inter: ["#0068a8", "#000000"], milan: ["#fb090b", "#000000"], napoli: ["#12a0d7", "#ffffff"], roma: ["#8e1f2f", "#f0bc42"],
  bayern: ["#dc052d", "#ffffff"], dortmund: ["#fde100", "#000000"], leverkusen: ["#e32221", "#000000"], psg: ["#004170", "#da291c"], "paris": ["#004170", "#da291c"],
  marseille: ["#2faee0", "#ffffff"], benfica: ["#e83030", "#ffffff"], porto: ["#00428c", "#ffffff"], ajax: ["#d2122e", "#ffffff"], psv: ["#ed1c24", "#ffffff"],
};

export function teamColours(name: string): [string, string] {
  const n = name.toLowerCase();
  const hit = Object.entries(COLOURS).find(([k]) => n.includes(k));
  if (hit) return hit[1];
  let h = 0;
  for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 360;
  return [`hsl(${h} 70% 42%)`, "#ffffff"];
}

/** Up to three letters for a badge: "Real Madrid" → RM, "Barcelona" → BAR, "Man City" → MC. */
export function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter((w) => w && !["fc", "cf", "ac", "sc", "afc", "de", "the"].includes(w.toLowerCase()));
  if (!words.length) return "?";
  return (words.length === 1 ? words[0]!.slice(0, 3) : words.slice(0, 3).map((w) => w[0]).join("")).toUpperCase();
}
