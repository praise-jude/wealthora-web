import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/lib/site";
import { clockNow } from "@/lib/virtual";
import { lagosDay, RESULT_DAYS } from "@/server/matchpages";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Football results by day",
  description: "Football results and fixtures day by day, with the score of every match and the prediction our AI made before kick-off.",
  alternates: { canonical: `${site.url}/results` },
};




const dayName = (day: string) => new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** The results archive: one link per day, so played matches stay linked after they drop off the live matches list. */
export default function ResultsIndex() {
  const today = clockNow();
  const days = Array.from({ length: RESULT_DAYS + 1 }, (_, i) => lagosDay(today - i * 86_400_000));
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-190 flex-col gap-5">
        <h1 className="m-0 text-[clamp(26px,4vw,36px)] font-extrabold">Football results by day</h1>
        <p className="m-0 text-body">Every match we covered, with the final score and the prediction our AI made before kick-off. For today&apos;s games and live scores, see <Link href="/matches">Matches</Link>.</p>
        <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
          {days.map((d, i) => (
            <li key={d}>
              <Link href={`/results/${d}`} prefetch={false} className="block rounded-xl border border-line bg-card px-4 py-3 text-sm font-semibold text-ink no-underline hover:border-orange">
                {i === 0 ? "Today · " : i === 1 ? "Yesterday · " : ""}
                {dayName(d)}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
