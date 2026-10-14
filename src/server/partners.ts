import "server-only";
import { create, get, nowIso, update } from "./appwrite";

/**
 * Payments and identity checks are sold by licensed providers, not by us: /developers lists them with our referral links, so a
 * business that signs up through us earns us their partner commission. Edited in Admin → Developer API (settings row
 * "apiPartners", one partner per line: Category | Name | https link | one-line description).
 */
export type Partner = { category: string; name: string; url: string; blurb: string };

export const DEFAULT_PARTNERS: Partner[] = [
  { category: "Payments", name: "Paystack", url: "https://paystack.com", blurb: "Card, bank transfer and USSD payments for Nigerian businesses." },
  { category: "Payments", name: "Flutterwave", url: "https://flutterwave.com", blurb: "Payments across Africa, with payouts and virtual accounts." },
  { category: "Identity checks", name: "Dojah", url: "https://dojah.io", blurb: "NIN, BVN and ID document checks with liveness." },
  { category: "Identity checks", name: "Smile ID", url: "https://usesmileid.com", blurb: "Selfie and ID verification across Africa." },
];

const parse = (text: string): Partner[] =>
  text
    .split(/\r?\n/)
    .map((l) => l.split("|").map((x) => x.trim()))
    .filter((p) => p.length >= 3 && p[0] && p[1] && /^https:\/\/[^\s]{4,300}$/.test(p[2]!))
    .slice(0, 20)
    .map(([category, name, url, blurb]) => ({ category: category!.slice(0, 40), name: name!.slice(0, 60), url: url!, blurb: (blurb ?? "").slice(0, 160) }));

export async function getPartners(): Promise<Partner[]> {
  const row = await get<{ value: string }>("settings", "apiPartners").catch(() => null);
  return row ? parse(row.value) : DEFAULT_PARTNERS;
}
export const partnersText = (list: Partner[]) => list.map((p) => [p.category, p.name, p.url, p.blurb].join(" | ")).join("\n");

export async function savePartners(text: string): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const list = parse(text);
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).length;
  if (lines && list.length !== lines) return { ok: false, error: "Each line needs: Category | Name | https:// link | description." };
  const value = partnersText(list);
  if (value.length > 4000) return { ok: false, error: "Too long: keep it to about 20 partners." };
  if (await get("settings", "apiPartners")) await update("settings", "apiPartners", { value, updated_at: nowIso() });
  else await create("settings", "apiPartners", { value, updated_by: null, updated_at: nowIso() });
  return { ok: true, count: list.length };
}
