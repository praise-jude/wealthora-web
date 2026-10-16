import { enterContest } from "@/server/contests";
import { get } from "@/server/appwrite";
import { guard, json, preflight } from "../../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * POST /api/v1/contests/{id}/entries {"name": "Tunde", "phone": "08031234567", "picks": {"<fixture id>": "1", ...}}
 * Enter a player from your own app (picks 1, X or 2 for every match). The same phone again updates the picks until kick-off.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, "contests");
  if (!g.ok) return g.res;
  const { id } = await params;
  if ((await get<{ user_id: string }>("contests", id).catch(() => null))?.user_id !== g.auth.userId) return json({ error: "Contest not found." }, 404);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const r = await enterContest(id, body ?? {});
  return r.ok ? json({ ok: true, message: r.message }) : json({ error: r.error }, 400);
}
