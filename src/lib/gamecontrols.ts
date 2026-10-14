/**
 * Every game an admin can switch off or give its own stake limit (Admin → Games → Game controls). The key is the last part of the
 * game's address (/dashboard/rocket → "rocket", /dashboard/racing/dogs → "dogs"), so pages, bets and the Games hub share it.
 */
export const GAMES: { key: string; name: string; group: "Live and crash" | "Draws" | "Casino" | "Virtual sports" | "Sports" | "AI" | "Platform" }[] = [
  { key: "rocket", name: "Rocket", group: "Live and crash" },
  { key: "jet", name: "Jet", group: "Live and crash" },
  { key: "danfo", name: "Danfo Rush", group: "Live and crash" },
  { key: "livewheel", name: "Live Wheel", group: "Live and crash" },
  { key: "keno80", name: "Keno 80", group: "Draws" },
  { key: "lotto90", name: "Lotto 5/90", group: "Draws" },
  { key: "lucky6", name: "Lucky 6", group: "Draws" },
  { key: "mines", name: "Mines", group: "Casino" },
  { key: "penalty", name: "Penalty Shootout", group: "Casino" },
  { key: "scratch", name: "Scratch Card", group: "Casino" },
  { key: "poker", name: "Video Poker", group: "Casino" },
  { key: "whot", name: "Naija Whot!", group: "Casino" },
  { key: "dragon", name: "Dragon Tiger", group: "Casino" },
  { key: "baccarat", name: "Baccarat", group: "Casino" },
  { key: "blackjack", name: "Blackjack", group: "Casino" },
  { key: "roulette", name: "Roulette", group: "Casino" },
  { key: "hilo", name: "Hi-Lo", group: "Casino" },
  { key: "race", name: "Horse Racing (instant)", group: "Casino" },
  { key: "slots", name: "Slots", group: "Casino" },
  { key: "keno", name: "Keno (instant)", group: "Casino" },
  { key: "plinko", name: "Plinko", group: "Casino" },
  { key: "dice", name: "Dice", group: "Casino" },
  { key: "wheel", name: "Wheel", group: "Casino" },
  { key: "coin", name: "Heads or Tails", group: "Casino" },
  { key: "virtual", name: "Virtual Football", group: "Virtual sports" },
  { key: "instant", name: "Instant Virtuals", group: "Virtual sports" },
  { key: "cup", name: "Virtual Nations Cup", group: "Virtual sports" },
  { key: "dogs", name: "Virtual Greyhounds", group: "Virtual sports" },
  { key: "horses", name: "Virtual Horse Racing", group: "Virtual sports" },
  { key: "ludo", name: "Ludo Race", group: "Virtual sports" },
  { key: "tennis", name: "Virtual Tennis", group: "Virtual sports" },
  { key: "boxing", name: "Virtual Boxing", group: "Virtual sports" },
  { key: "ayo", name: "Ayo Showdown", group: "Virtual sports" },
  { key: "specials", name: "Specials", group: "Sports" },
  { key: "duels", name: "Challenge a friend (duels)", group: "Sports" },
  { key: "coins", name: "Wealth Coins shop", group: "Sports" },
  { key: "bills", name: "Airtime and bills", group: "Sports" },
  { key: "tipmarket", name: "Tipster marketplace (paid slips)", group: "Sports" },
  { key: "giftcards", name: "Gift cards and e-PINs", group: "Sports" },
  { key: "events", name: "Event tickets", group: "Platform" },
  { key: "apipromo", name: "API sales banner (home page and dashboard)", group: "Platform" },
  { key: "store", name: "Wealthora Store (merchandise)", group: "Platform" },
  { key: "fantasy", name: "Naija Fantasy 5", group: "Sports" },
  { key: "battle", name: "Tipster Battle (free weekly tipping contest)", group: "Sports" },
  { key: "ambassador", name: "Ambassador programme", group: "Platform" },
  { key: "ai", name: "ALL AI: master switch (off = Ask Wealthora and AI Tips both paused, no AI used anywhere)", group: "AI" },
  { key: "assistant", name: "Ask Wealthora (AI chat for members)", group: "AI" },
  { key: "tips", name: "AI Tips (free public predictions)", group: "AI" },
  { key: "api", name: "Developer API (every /api/v1 call: tips and bills)", group: "Platform" },
  { key: "widget", name: "Free AI Tips widget on other websites", group: "Platform" },
  { key: "telegram", name: "Telegram tips channel posts", group: "Platform" },
  { key: "tipsalerts", name: "Daily AI Tips alerts to members (push and email)", group: "Platform" },
  { key: "tips-pro", name: "AI Tips Pro (paid plan: no new sales; Pro members keep their extra tips)", group: "Platform" },
  { key: "advertise", name: "Adverts (no new bookings and no adverts shown)", group: "Platform" },
  { key: "basketball", name: "Virtual Basketball", group: "Virtual sports" },
];
export const GAME_KEYS = new Set(GAMES.map((g) => g.key));
export const gameName = (key: string) => GAMES.find((g) => g.key === key)?.name ?? key;

/** One game's controls: switched off, and its own most-per-bet in kobo (null = the site's maximum stake). */
export type GameControl = { off: boolean; max: number | null };
export type GameControls = Record<string, GameControl>;
/** The game key for a page address ("/dashboard/games/keno80" → "keno80"). */
export const gameKeyOf = (href: string) => href.split("/").filter(Boolean).pop() ?? "";
