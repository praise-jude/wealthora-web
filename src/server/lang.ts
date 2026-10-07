import "server-only";
import { cookies } from "next/headers";
import { dictFor, isLang, LANG_COOKIE, type Dict, type Lang } from "@/lib/i18n";

/** The visitor's chosen language for the public pages (English if none). */
export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v) ? v : "en";
}

export async function getDict(): Promise<{ lang: Lang; t: Dict }> {
  const lang = await getLang();
  return { lang, t: dictFor(lang) };
}
