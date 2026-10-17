import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/lib/site";
import { latestNews } from "@/server/scores";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Football news: results round-ups from every league",
  description: "Results round-ups from the Premier League, Champions League, La Liga, Serie A, Bundesliga and more, written the morning after every match day.",
  alternates: { canonical: `${site.url}/football/news` },
};

const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long" });

export default async function NewsPage() {
  const news = await latestNews(40).catch(() => []);
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(24px,5vw,56px)]">
      <div className="mx-auto flex max-w-[800px] flex-col gap-5">
        <div className="flex flex-col gap-1">
          <Link href="/football" className="w-fit text-sm font-semibold text-orange no-underline">← Live scores</Link>
          <h1 className="m-0 text-[clamp(24px,4vw,36px)] font-extrabold">Football news</h1>
          <p className="m-0 text-sm text-body">Every league&apos;s results, rounded up the morning after.</p>
        </div>
        {news.length === 0 ? (
          <p className="m-0 rounded-xl border border-line bg-card p-5 text-sm text-body">The first round-ups appear the morning after the next match day.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {news.map((n) => (
              <li key={n.id}>
                <Link href={`/football/news/${n.id}`} className="flex flex-col gap-1 rounded-xl border border-line bg-card p-4 text-ink no-underline hover:border-orange">
                  <span className="text-xs font-bold uppercase tracking-wide text-orange">{n.league} · {when(n.createdAt)}</span>
                  <span className="text-base font-extrabold">{n.title}</span>
                  <span className="line-clamp-2 text-sm text-body">{n.body.split("\n")[0]}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
