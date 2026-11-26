import type { Metadata } from "next";
import { SocialCompose, SocialPosts, SocialSettings, type PostView } from "@/components/admin/SocialManager";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { connectionStatus, getSocialCfg, parseResults, PLATFORMS, recentPosts } from "@/server/social";
import { lagosToday } from "@/server/scores";

export const metadata: Metadata = { title: "Social Media Manager" };
export const dynamic = "force-dynamic";

const NAMES = { telegram: "Telegram", facebook: "Facebook Page", instagram: "Instagram", whatsapp: "WhatsApp Status" } as const;

export default async function AdminSocialPage() {
  await requireAdmin("content.manage");
  const [conn, cfg, posts] = await Promise.all([connectionStatus(), getSocialCfg(), recentPosts(60)]);
  const today = lagosToday();
  const count = (f: (p: (typeof posts)[number]) => boolean) => posts.filter(f).length;
  const stats = [
    { label: "Posted today", value: count((p) => p.status === "posted" && p.day === today) },
    { label: `Automatic today (of ${cfg.max})`, value: count((p) => p.day === today && p.kind !== "custom") },
    { label: "Waiting / scheduled", value: count((p) => p.status === "queued" || p.status === "review") },
    { label: "Failed", value: count((p) => p.status === "failed") },
  ];
  const view: PostView[] = posts.map((p) => {
    const r = parseResults(p);
    return {
      id: p.$id, title: p.title, kind: p.kind, status: p.status, caption: p.caption, postAt: String(p.post_at), postedAt: p.posted_at ? String(p.posted_at) : null, attempts: p.attempts ?? 0,
      results: PLATFORMS.filter((x) => r[x]).map((x) => ({ platform: x, ok: r[x]!.ok, error: r[x]!.error })),
    };
  });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Social Media Manager</h1>
        <p className="m-0 max-w-3xl text-sm text-body">
          WealthoraBet score pictures and your announcements, posted to Telegram, your Facebook Page and Instagram from here. WhatsApp has no posting API for Status, so use the
          Download button on any post and share it from your phone.
        </p>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-3">
        {(Object.keys(NAMES) as (keyof typeof NAMES)[]).map((k) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-sm font-extrabold">{NAMES[k]}</span>
            <span className={`text-xs font-bold ${conn[k].ok ? "text-success" : k === "whatsapp" ? "text-muted" : "text-danger"}`}>{conn[k].ok ? "● Connected" : k === "whatsapp" ? "By hand" : "● Not connected"}</span>
            <span className="text-xs text-muted">{conn[k].detail}</span>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,160px),1fr))] gap-3">
        {stats.map((s) => (
          <Card key={s.label} className="flex flex-col p-4">
            <span className="text-xs text-muted">{s.label}</span>
            <strong className="text-2xl">{s.value}</strong>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Automatic score pictures</CardTitle>
          <SocialSettings on={cfg.on} auto={cfg.auto} max={cfg.max} bet={cfg.bet} betMeta={cfg.betMeta} />
        </Card>
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>New post</CardTitle>
          <SocialCompose />
        </Card>
      </div>

      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>Posts</CardTitle>
        <SocialPosts posts={view} />
      </Card>

      <Card className="flex flex-col gap-2 p-5 text-sm text-body">
        <CardTitle>Setup</CardTitle>
        <p className="m-0">Keys go in the server settings → wealthora-web → Settings → Environment Variables (Production, Sensitive), then redeploy:</p>
        <ul className="m-0 flex flex-col gap-1 pl-5">
          <li><strong>Telegram</strong>: already set (TELEGRAM_BOT_TOKEN, TELEGRAM_TIPS_CHAT). Posts go to your free tips channel.</li>
          <li><strong>Facebook Page</strong>: FB_PAGE_ID and FB_PAGE_TOKEN (a long-lived Page access token with pages_manage_posts and pages_read_engagement).</li>
          <li><strong>Instagram</strong>: IG_USER_ID (the Instagram Business account linked to that Page; uses the same FB_PAGE_TOKEN, with instagram_basic and instagram_content_publish).</li>
        </ul>
      </Card>
    </div>
  );
}
