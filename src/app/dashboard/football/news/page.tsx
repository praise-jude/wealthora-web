import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/server/auth";
import { ProLock } from "@/components/football/ProLock";
import { latestNews, scoresPro } from "@/server/scores";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Football news" };

const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long" });

export default async function NewsPage() {
  const user = await requireUser();
  // Live Scores Pro (comes with AI Tips Pro): today's scores stay free, this page doesn't.
  if (!(await scoresPro(user)))
    return (
      <div className="flex max-w-[720px] flex-col gap-4">
        <Link href="/dashboard/football" className="w-fit text-sm font-semibold text-orange no-underline">← Live scores</Link>
        <ProLock what="The daily football news" />
      </div>
    );
  const news = await latestNews(40).catch(() => []);
  return (
    <div className="flex max-w-[800px] flex-col gap-5">
        <div className="flex flex-col gap-1">
          <Link href="/dashboard/football" className="w-fit text-sm font-semibold text-orange no-underline">← Live scores</Link>
          <h1 className="m-0 text-2xl font-extrabold">Football news</h1>
          <p className="m-0 text-sm text-body">Every league&apos;s results, rounded up the morning after.</p>
        </div>
        {news.length === 0 ? (
          <p className="m-0 rounded-xl border border-line bg-card p-5 text-sm text-body">The first round-ups appear the morning after the next match day.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {news.map((n) => (
              <li key={n.id}>
                <Link href={`/dashboard/football/news/${n.id}`} className="flex flex-col gap-1 rounded-xl border border-line bg-card p-4 text-ink no-underline hover:border-orange">
                  <span className="text-xs font-bold uppercase tracking-wide text-orange">{n.league} · {when(n.createdAt)}</span>
                  <span className="text-base font-extrabold">{n.title}</span>
                  <span className="line-clamp-2 text-sm text-body">{n.body.split("\n")[0]}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
