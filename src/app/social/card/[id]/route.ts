import { get } from "@/server/appwrite";
import { socialCardImage, socialCardJpeg } from "@/server/socialcard";
import type { SocialCard } from "@/lib/socialcard";

export const dynamic = "force-dynamic";

/**
 * The picture of a social post, public so Facebook, Instagram and Telegram can fetch it. ?f=jpg gives JPEG (Instagram only takes
 * JPEG). A deleted or unknown post is a 404. The picture of a post never changes, so caches may keep it.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  if (!/^[a-z0-9]{6,40}$/i.test(id)) return new Response("Not found", { status: 404 });
  const post = await get<{ card: string; status: string }>("social_posts", id).catch(() => null);
  if (!post || post.status === "deleted") return new Response("Not found", { status: 404 });
  const card = JSON.parse(post.card) as SocialCard;
  const headers = { "Cache-Control": "public, max-age=3600" };
  if (new URL(request.url).searchParams.get("f") === "jpg") {
    const jpg = await socialCardJpeg(card);
    if (jpg) return new Response(new Uint8Array(jpg), { headers: { ...headers, "Content-Type": "image/jpeg" } });
  }
  const img = await socialCardImage(card);
  return new Response(img.body, { headers: { ...headers, "Content-Type": "image/png" } });
}
