import "server-only";
import { create, get, listAll, newId, nowIso, Q, remove, update } from "./appwrite";
import { storeImage } from "./media";

/** Sponsors and partners shown on the home page (Admin → Content → Sponsors). */
export type Sponsor = { id: string; name: string; logo: string; url: string | null; tier: "headline" | "partner"; active: boolean };
type Row0 = { name: string; logo: string; url: string | null; tier: string; active: boolean | null; sort: number | null; created_at: string };

export async function listSponsors(activeOnly = true): Promise<Sponsor[]> {
  const rows = await listAll<Row0>("sponsors", activeOnly ? [Q.equal("active", true)] : []);
  return rows
    .sort((a, b) => (a.tier === b.tier ? (a.sort ?? 0) - (b.sort ?? 0) || a.created_at.localeCompare(b.created_at) : a.tier === "headline" ? -1 : 1))
    .map((r) => ({ id: r.$id, name: r.name, logo: r.logo, url: r.url, tier: r.tier === "headline" ? "headline" : "partner", active: Boolean(r.active) }));
}

export async function addSponsor(name: string, url: string, tier: string, logo: File): Promise<{ ok: true } | { ok: false; error: string }> {
  const n = name.trim().replace(/\s+/g, " ");
  if (n.length < 2 || n.length > 100) return { ok: false, error: "Enter the sponsor's name." };
  const link = url.trim();
  if (link && !/^https:\/\/[^\s]{4,290}$/.test(link)) return { ok: false, error: "The website link must start with https://" };
  const up = await storeImage(logo);
  if (!up.ok) return { ok: false, error: up.error };
  await create("sponsors", newId(), { name: n, logo: up.url, url: link || null, tier: tier === "headline" ? "headline" : "partner", active: true, sort: 0, created_at: nowIso() });
  return { ok: true };
}

export async function setSponsor(id: string, action: "show" | "hide" | "delete"): Promise<boolean> {
  if (!(await get("sponsors", id))) return false;
  if (action === "delete") await remove("sponsors", id);
  else await update("sponsors", id, { active: action === "show" });
  return true;
}
