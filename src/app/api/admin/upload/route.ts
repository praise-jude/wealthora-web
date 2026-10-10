import { audit } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { storeImage } from "@/server/media";

/** Admin photo upload. Content managers and investment admins only. */
export async function POST(req: Request) {
  // Only from our own pages: a form on another site can't post here with the admin's cookie.
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return Response.json({ error: "Upload from the Admin Centre." }, { status: 403 });
  let admin;
  try {
    admin = await requireAdmin("admin.access");
  } catch {
    return Response.json({ error: "Please sign in again." }, { status: 401 });
  }
  if (admin.role !== "super_admin" && admin.role !== "investment_admin" && admin.role !== "support_admin") {
    return Response.json({ error: "You don't have permission to upload photos." }, { status: 403 });
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Choose a photo first." }, { status: 400 });
  const result = await storeImage(file);
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
  await audit({ actor: admin, action: `uploaded photo ${result.url}`, ip: await clientIp() }).catch(() => {});
  return Response.json({ url: result.url });
}
