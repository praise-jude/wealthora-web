import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArticleForm } from "@/components/admin/ArticleForm";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { getArticleAdmin, todayKey } from "@/server/queries/articles";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Edit article" };

export default async function EditArticlePage({ params }: PageProps<"/admin/read-and-earn/[id]">) {
  await requireAdmin("rewards.manage");
  const { id } = await params;
  const a = await getArticleAdmin(id);
  if (!a) notFound();

  return (
    <>
      <Link href="/admin/read-and-earn" className="w-fit text-sm font-semibold">
        ← All posts
      </Link>
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Edit article</CardTitle>
        <p className="m-0 text-xs leading-relaxed text-muted">Points already earned by members are never changed. A new points value only applies to members who haven&apos;t earned this article yet.</p>
        <ArticleForm
          defaults={{ id: a.$id, title: a.title, summary: a.summary ?? "", body: a.body, points: a.points, publishOn: a.publish_on, status: a.status }}
          pointValue={(await getSettings()).readPointValue}
          today={todayKey()}
        />
      </Card>
    </>
  );
}
