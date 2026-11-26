"use server";

import { revalidatePath } from "next/cache";
import { get, update } from "@/server/appwrite";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { addPost, configured, PLATFORMS, publishPost, saveSocialCfg, type SocialPost } from "@/server/social";
import { site } from "@/lib/site";

/** Admin → Social Media Manager (the members' tipster actions are in social.ts). */
export type SocialAdminState = { error?: string; success?: string } | undefined;
const done = () => revalidatePath("/admin/social");

/** Automatic posts on/off, without approval or not, and how many a day. */
export async function saveSocialCfgAction(_prev: SocialAdminState, form: FormData): Promise<SocialAdminState> {
  const admin = await requireAdmin("content.manage");
  const max = Math.round(Number(form.get("max")));
  if (!(max >= 1 && max <= 30)) return { error: "Posts a day: 1 to 30." };
  const bet = String(form.get("bet") ?? "").trim();
  if (bet.length > 300) return { error: "Betting line: up to 300 characters." };
  const v = { on: form.get("on") === "on", auto: form.get("auto") === "on", max, bet, betMeta: form.get("betMeta") === "on" };
  await saveSocialCfg(v, admin.id);
  await audit({ actor: admin, action: `set social posting: automatic ${v.on ? "on" : "off"}, ${v.auto ? "no approval" : "approval needed"}, ${max} a day`, ip: await clientIp() }).catch(() => {});
  done();
  return { success: "Saved." };
}

/** An announcement of the admin's own: picture with title and text, posted now or at a chosen time (Lagos time). */
export async function composeSocialAction(_prev: SocialAdminState, form: FormData): Promise<SocialAdminState> {
  const admin = await requireAdmin("content.manage");
  const title = String(form.get("title") ?? "").trim(), body = String(form.get("body") ?? "").trim();
  const caption = String(form.get("caption") ?? "").trim();
  const when = String(form.get("when") ?? "").trim();
  if (title.length < 3 || title.length > 70) return { error: "Title: 3 to 70 characters (it goes on the picture)." };
  if (body.length < 3 || body.length > 220) return { error: "Text on the picture: 3 to 220 characters." };
  if (caption.length > 2000) return { error: "Caption: up to 2,000 characters." };
  let postAt = new Date().toISOString();
  if (when) {
    const t = Date.parse(`${when}:00+01:00`);
    if (!Number.isFinite(t)) return { error: "Pick a valid date and time." };
    if (t < Date.now() - 60_000) return { error: "That time has passed. Leave it empty to post now." };
    postAt = new Date(t).toISOString();
  }
  if (!PLATFORMS.some(configured)) return { error: "No platform is connected yet: add the keys in the server settings first (see Setup on this page)." };
  const id = await addPost({
    kind: "custom", title, caption: caption || `${title}\n\n${body}\n\n${site.url}\n#WealthoraBet`, card: { kind: "custom", title, body }, status: "queued", postAt, by: admin.id,
  });
  if (!id) return { error: "Couldn't save the post. Try again." };
  await audit({ actor: admin, action: `${when ? `scheduled a social post for ${when}` : "posted on social media"}: ${title}`, ip: await clientIp() }).catch(() => {});
  if (!when) {
    const p = await get<SocialPost>("social_posts", id);
    if (p) {
      const r = await publishPost(p);
      done();
      return r.status === "posted" ? { success: "Posted to every connected platform." } : { error: "Saved, but some platforms refused it: see the post below (it retries by itself)." };
    }
  }
  done();
  return { success: `Scheduled for ${when.replace("T", " ")} (Lagos time).` };
}

/** Approve / post now, retry, delete or re-word one post. */
export async function socialPostAction(id: string, what: "post" | "retry" | "delete" | "caption", caption?: string): Promise<SocialAdminState> {
  const admin = await requireAdmin("content.manage");
  const p = await get<SocialPost>("social_posts", String(id).slice(0, 40)).catch(() => null);
  if (!p || p.status === "deleted") return { error: "That post is gone." };
  if (what === "delete") {
    await update("social_posts", p.$id, { status: "deleted" });
    await audit({ actor: admin, action: `deleted a social post: ${p.title}`, ip: await clientIp() }).catch(() => {});
    done();
    return { success: p.status === "posted" ? "Removed from the list. (Already published posts stay on the platforms: delete them there.)" : "Deleted." };
  }
  if (what === "caption") {
    const c = (caption ?? "").trim();
    if (c.length < 3 || c.length > 2000) return { error: "Caption: 3 to 2,000 characters." };
    if (p.status === "posted") return { error: "It's already published: edit it on the platform instead." };
    await update("social_posts", p.$id, { caption: c });
    done();
    return { success: "Caption saved." };
  }
  if (p.status === "posted" && what === "post") return { error: "Already posted." };
  const fresh = { ...p, status: "queued" as const, attempts: what === "retry" ? 0 : p.attempts, post_at: new Date().toISOString() };
  await update("social_posts", p.$id, { status: "queued", attempts: fresh.attempts, post_at: fresh.post_at });
  const r = await publishPost(fresh);
  await audit({ actor: admin, action: `${what === "retry" ? "retried" : "posted"} a social post: ${p.title} (${r.status})`, ip: await clientIp() }).catch(() => {});
  done();
  return r.status === "posted" ? { success: "Posted." } : { error: "Some platforms refused it: see the details on the post." };
}
