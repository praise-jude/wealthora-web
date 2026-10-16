import { closeContest, contestBoard, getContest } from "@/server/contests";
import { get } from "@/server/appwrite";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

const own = async (id: string, userId: string) => (await get<{ user_id: string }>("contests", id).catch(() => null))?.user_id === userId;

/** GET /api/v1/contests/{id}: the matches with results, and the leaderboard (scored automatically; ties share a rank). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, "contests");
  if (!g.ok) return g.res;
  const { id } = await params;
  const c = await getContest(id);
  if (!c || !(await own(id, g.auth.userId))) return json({ error: "Contest not found." }, 404);
  return json({ contest: c, leaderboard: await contestBoard(c, 500) });
}

/** DELETE /api/v1/contests/{id}: end the contest early (no more entries; the board stays). */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, "contests");
  if (!g.ok) return g.res;
  const { id } = await params;
  const r = await closeContest(g.auth.userId, id);
  return r.ok ? json({ ok: true }) : json({ error: r.error }, 404);
}
