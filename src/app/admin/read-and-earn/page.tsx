import type { Metadata } from "next";
import Link from "next/link";
import { ArticleForm } from "@/components/admin/ArticleForm";
import { ArticleStatusToggle } from "@/components/admin/ArticleStatusToggle";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { requireAdmin } from "@/server/auth";
import { listArticlesAdmin } from "@/server/queries/articles";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Read & Earn" };

export default async function AdminReadAndEarnPage() {
  await requireAdmin("rewards.manage");
  const { today, postedToday, articles } = await listArticlesAdmin();
  const cfg = await getSettings();
  const DEFAULT_POINTS = cfg.readPoints;
  const POINT_VALUE_NGN = cfg.readPointValue;
  const DAILY_LIMIT = cfg.readDailyLimit;
  const paid = articles.reduce((s, a) => s + a.pointsPaid, 0);

  return (
    <>
      <section aria-label="Summary" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,190px),1fr))] gap-3">
        <Card className="flex flex-col gap-1.5 p-4">
          <span className="text-xs text-muted">Posted today</span>
          <span className="text-[22px] font-extrabold">{postedToday}</span>
          <span className={postedToday ? "text-xs font-semibold text-success" : "text-xs font-semibold text-warning"}>{postedToday ? "Members have something to read" : "Post one so members can earn today"}</span>
        </Card>
        <Card className="flex flex-col gap-1.5 p-4">
          <span className="text-xs text-muted">Points paid, all time</span>
          <span className="text-[22px] font-extrabold">{paid.toLocaleString("en-US")}</span>
          <span className="text-xs text-muted">= ₦{(paid * POINT_VALUE_NGN).toLocaleString("en-NG")}</span>
        </Card>
        <Card className="flex flex-col gap-1.5 p-4">
          <span className="text-xs text-muted">Rules</span>
          <span className="text-[15px] font-bold">{DEFAULT_POINTS} points per article</span>
          <span className="text-xs text-muted">
            ₦{DEFAULT_POINTS * POINT_VALUE_NGN} · max {DAILY_LIMIT} a day per member
          </span>
        </Card>
      </section>

      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Post a new article</CardTitle>
        <p className="m-0 text-xs leading-relaxed text-muted">
          Only admins can post. Members read each article once and earn its points straight into their Reward wallet. Post fresh articles every day so members always have something new to read.
        </p>
        <ArticleForm defaults={{ title: "", summary: "", body: "", points: DEFAULT_POINTS, publishOn: today, status: "published" }} pointValue={POINT_VALUE_NGN} today={today} />
      </Card>

      <Card className="flex flex-col gap-1.5 p-5">
        <CardTitle className="mb-2">All posts</CardTitle>
        {articles.length === 0 ? (
          <p className="m-0 text-sm text-muted">No posts yet. Write the first one above.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {articles.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft py-3 text-[13px] first:border-t-0">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-semibold">{a.title}</span>
                  <span className="text-xs text-muted">
                    {a.status === "draft" ? "Draft" : a.live ? `Live since ${a.publishOn}` : `Scheduled for ${a.publishOn}`} · {a.words} words · {a.points} points · {a.rewarded} rewarded of {a.readers} readers · {a.pointsPaid} points paid
                  </span>
                </div>
                <StatusBadge tone={a.status === "draft" ? "neutral" : a.live ? "success" : "info"}>{a.status === "draft" ? "Draft" : a.live ? "Live" : "Scheduled"}</StatusBadge>
                <Link prefetch={false} href={`/admin/read-and-earn/${a.id}`} className="inline-flex h-8 items-center rounded-md border border-line bg-card px-3 text-xs font-semibold text-ink hover:border-orange hover:text-orange">
                  Edit
                </Link>
                <ArticleStatusToggle id={a.id} status={a.status} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
