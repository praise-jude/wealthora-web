/**
 * Languages for the public pages (home, sign-in, sign-up, header). The choice is kept in the "lang" cookie; English is the
 * default. In the member area the menus (lib/i18n/menu.ts) and the main pages - home, Sports and the bet slip, My Bets, Games (lib/i18n/member.ts) - follow the choice. Translations other than English were drafted by machine and should be
 * checked by fluent speakers.
 */
import { en, type Dict } from "./en";
import { ha } from "./ha";
import { ig } from "./ig";
import { pcm } from "./pcm";
import { yo } from "./yo";

export type { Dict };
export const LANGS = [
  { code: "en", label: "English" },
  { code: "pcm", label: "Pidgin" },
  { code: "yo", label: "Yorùbá" },
  { code: "ha", label: "Hausa" },
  { code: "ig", label: "Igbo" },
] as const;
export type Lang = (typeof LANGS)[number]["code"];
export const LANG_COOKIE = "lang";

const dicts: Record<Lang, Dict> = { en, pcm, yo, ha, ig };
export const isLang = (v: unknown): v is Lang => typeof v === "string" && v in dicts;
export const dictFor = (lang: Lang): Dict => dicts[lang] ?? en;
