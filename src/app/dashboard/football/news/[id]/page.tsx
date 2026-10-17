import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth";
import { ProLock } from "@/components/football/ProLock";
import { newsItem, scoresPro } from "@/server/scores";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/dashboard/football/news/[id]">): Promise<Metadata> {
  const n = await newsItem((await params).id).catch(() => null);
  return { title: n?.title ?? "Story not found" };
}

export default async function NewsStory({ params }: PageProps<"/dashboard/football/news/[id]">) {
  const user = await requireUser();
  // Live Scores Pro (comes with AI Tips Pro): today's scores stay free, this page doesn't.
  if (!(await scoresPro(user)))
    return (
      <div className="flex max-w-[720px] flex-col gap-4">
        <Link href="/dashboard/football/news" className="w-fit text-sm font-semibold text-orange no-underline">← Football news</Link>
        <ProLock what="The daily football news" />
      </div>
    );
  const n = await newsItem((await params).id).catch(() => null);
  if (!n) notFound();
  const when = new Date(n.createdAt).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return (
    <article className="flex max-w-[720px] flex-col gap-4">
        <Link href="/dashboard/football/news" className="w-fit text-sm font-semibold text-orange no-underline">← Football news</Link>
        <span className="text-xs font-bold uppercase tracking-wide text-orange">{n.league}</span>
        <h1 className="m-0 text-[clamp(24px,4vw,34px)] font-extrabold leading-tight">{n.title}</h1>
        <p className="m-0 text-xs text-muted">Wealthora Bet · {when}</p>
        {n.body.split(/\n{2,}/).map((p, i) => (
          <p key={i} className="m-0 whitespace-pre-line leading-relaxed text-body">{p}</p>
        ))}
        <div className="flex flex-wrap gap-2 pt-2">
          {n.code && (
            <Link href={`/dashboard/football/${n.code.toLowerCase()}`} className="rounded-lg border border-line bg-card px-4 py-2 text-sm font-semibold text-ink no-underline hover:border-orange">
              {n.league} table →
            </Link>
          )}
          <Link href="/dashboard/football" className="rounded-lg bg-orange px-4 py-2 text-sm font-semibold text-white no-underline hover:bg-blue">Live scores →</Link>
        </div>
    </article>
  );
}
