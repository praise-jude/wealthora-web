import { upcomingPreviews } from "@/server/previewapi";
import { guard, json, preflight } from "../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/previews: the next 2 days' matches with a short written preview and the numbers behind it (up to 40). */
export async function GET(request: Request) {
  const g = await guard(request, "previews");
  if (!g.ok) return g.res;
  return json({ previews: await upcomingPreviews() });
}
