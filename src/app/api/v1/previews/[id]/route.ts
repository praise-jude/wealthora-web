import { onePreview, previewArticle } from "@/server/previewapi";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * GET /api/v1/previews/{id}: one match's preview and numbers.
 * GET /api/v1/previews/{id}?article=1&words=300: plus a ready-to-publish article (150, 300, 450 or 600 words), written only from
 * our model's numbers (no invented injuries or news).
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, "previews");
  if (!g.ok) return g.res;
  const id = (await params).id;
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return json({ error: "Unknown match." }, 404);
  const p = await onePreview(id);
  if (!p) return json({ error: "No preview for this match (unknown, finished, or no odds yet)." }, 404);
  const u = new URL(request.url).searchParams;
  if (u.get("article") !== "1") return json(p);
  const a = await previewArticle(id, Number(u.get("words")) || 300);
  return json({ ...p, article: a ?? null, ...(a ? {} : { articleError: "The AI writer is busy. Try again in a minute." }) });
}
