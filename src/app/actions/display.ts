"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { isDisplayCurrency } from "@/lib/countries";
import { DISPLAY_COOKIE } from "@/server/displayCurrency";

/** Choose the currency shown next to amounts, or "auto" to follow the country you are visiting from. */
export async function setDisplayCurrency(code: string): Promise<{ ok: boolean }> {
  const jar = await cookies();
  if (code === "auto") jar.delete(DISPLAY_COOKIE);
  else if (isDisplayCurrency(code)) jar.set(DISPLAY_COOKIE, code, { maxAge: 60 * 60 * 24 * 365, path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  else return { ok: false };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}
