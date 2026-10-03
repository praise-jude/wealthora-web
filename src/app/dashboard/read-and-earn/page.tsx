import type { Metadata } from "next";
import Link from "next/link";
import { FaBookOpen, FaCircleCheck, FaClock, FaCoins } from "react-icons/fa6";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { requireUser } from "@/server/auth";
import { readingSummary } from "@/server/queries/articles";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Read & Earn" };

export default async function ReadAndEarnPage() {
  const user = await requireUser();
  const s = await readingSummary(user.id);
  const POINT_VALUE_NGN = (await getSettings()).readPointValue;
  const todays = s.cards.filter((c) => c.isToday);
  const earlier = s.cards.filter((c) => !c.isToday);
  const limitHit = s.earnedToday >= s.dailyLimit;

  const card = (c: (typeof s.cards)[number]) => (
    <Link
      key={c.id}
      prefetch={false}
      href={`/dashboard/read-and-earn/${c.id}`}
      className="group flex flex-col gap-3 rounded-lg border border-line bg-card p-5 text-ink shadow-card transition-transform duration-300 hover:-translate-y-1 hover:text-ink"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="m-0 text-base font-bold leading-snug group-hover:text-orange">{c.title}</h3>
        {c.earned ? (
          <StatusBadge tone="success" className="shrink-0 whitespace-nowrap">
            <FaCircleCheck aria-hidden /> Earned
          </StatusBadge>
        ) : (
          <StatusBadge tone="warning" className="shrink-0 whitespace-nowrap">+{c.points} pts</StatusBadge>
        )}
      </div>
      {c.summary && <p className="m-0 text-sm leading-relaxed text-body">{c.summary}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <FaClock aria-hidden /> {c.minutes} min read
        </span>
        <span className="inline-flex items-center gap-1.5">
          <FaCoins aria-hidden /> {c.points} points · ₦{c.naira.toLocaleString("en-NG")}
        </span>
      </div>
    </Link>
  );

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Read &amp; Earn</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          New articles are posted every day. Read each one to the end and earn points, paid straight into your Reward wallet (1 point = ₦{POINT_VALUE_NGN}).
        </p>
      </div>

      <section aria-label="Your points" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-4">
        <Card className="flex flex-col gap-1 p-5">
          <span className="text-[13px] text-muted">Total points earned</span>
          <span className="text-[26px] font-extrabold">{s.totalPoints.toLocaleString("en-US")}</span>
          <span className="text-xs text-muted">= ₦{(s.totalPoints * POINT_VALUE_NGN).toLocaleString("en-NG")} in your Reward wallet</span>
        </Card>
        <Card className="flex flex-col gap-1 p-5">
          <span className="text-[13px] text-muted">Articles read &amp; rewarded</span>
          <span className="text-[26px] font-extrabold">{s.totalArticles}</span>
          <span className="text-xs text-muted">all time</span>
        </Card>
        <Card className="flex flex-col gap-1 p-5">
          <span className="text-[13px] text-muted">Today</span>
          <span className="text-[26px] font-extrabold">
            {s.earnedToday} <span className="text-base font-semibold text-muted">of {s.dailyLimit}</span>
          </span>
          <span className="text-xs text-muted">{limitHit ? "Daily limit reached. See you tomorrow!" : "articles you can still earn from today"}</span>
        </Card>
      </section>

      {s.cards.length === 0 ? (
        <EmptyState icon={<FaBookOpen />} title="No articles yet" body="New articles are posted every day. Check back soon, there'll be points waiting for you." />
      ) : (
        <>
          <section className="flex flex-col gap-3" aria-labelledby="today-title">
            <h2 id="today-title" className="m-0 text-lg font-bold">
              Today&apos;s articles
            </h2>
            {todays.length === 0 ? (
              <p className="m-0 rounded-lg border border-dashed border-line bg-card px-5 py-6 text-sm text-muted">Nothing new yet today. Check back later, or catch up on earlier articles below.</p>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-4">{todays.map(card)}</div>
            )}
          </section>
          {earlier.length > 0 && (
            <section className="flex flex-col gap-3" aria-labelledby="earlier-title">
              <h2 id="earlier-title" className="m-0 text-lg font-bold">
                Earlier articles
              </h2>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-4">{earlier.map(card)}</div>
            </section>
          )}
        </>
      )}
    </>
  );
}
