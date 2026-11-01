import { parsePicture, pictureImage } from "@/server/apipictures";
import { file, guard, json, preflight } from "../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** Betting Picture Maker: POST /api/v1/pictures with your own picks as JSON (see /developers); the PNG comes straight back. */
export async function POST(request: Request) {
  const g = await guard(request, "pictures");
  if (!g.ok) return g.res;
  const p = parsePicture(((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>);
  if ("error" in p) return json(p, 400);
  return file(await pictureImage(p).arrayBuffer(), "image/png");
}
