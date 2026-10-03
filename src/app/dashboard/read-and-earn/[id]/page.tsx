import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArticleBody } from "@/components/dashboard/ArticleBody";
import { ReadTracker } from "@/components/dashboard/ReadTracker";
import { requireUser } from "@/server/auth";
import { articleForMember } from "@/server/queries/articles";
import { getSettings } from "@/server/settings";

export async function generateMetadata({ params }: PageProps<"/dashboard/read-and-earn/[id]">): Promise<Metadata> {
  void params;
  return { title: "Read & Earn" };
}

export default async function ArticlePage({ params }: PageProps<"/dashboard/read-and-earn/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const found = await articleForMember(user.id, id);
  if (!found) notFound();
  const { article: a, rewarded } = found;
  const POINT_VALUE_NGN = (await getSettings()).readPointValue;
  const minutes = Math.max(1, Math.round((a.words ?? 0) / 230));

  return (
    <article className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
      <Link href="/dashboard/read-and-earn" className="w-fit text-sm font-semibold">
        ← All articles
      </Link>
      <header className="flex flex-col gap-3">
        <span className="text-[13px] font-semibold tracking-[.2em] text-orange">READ &amp; EARN</span>
        <h1 className="m-0 text-[clamp(26px,4vw,36px)] font-extrabold leading-tight text-balance">{a.title}</h1>
        <p className="m-0 text-sm text-muted">
          {minutes} min read · {a.points} points (₦{(a.points * POINT_VALUE_NGN).toLocaleString("en-NG")})
        </p>
        {a.summary && <p className="m-0 text-lg leading-relaxed text-body">{a.summary}</p>}
      </header>
      <ArticleBody text={a.body} />
      <ReadTracker articleId={id} points={a.points} naira={a.points * POINT_VALUE_NGN} alreadyEarned={rewarded} />
    </article>
  );
}
