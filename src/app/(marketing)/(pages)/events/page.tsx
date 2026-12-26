import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/lib/site";
import { upcomingEvents } from "@/server/eventtickets";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Events and tickets",
  description: `Match screenings, viewing centres, concerts and comedy shows: buy tickets on ${site.name} and show the code at the door.`,
  alternates: { canonical: `${site.url}/events` },
};

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const from = (prices: number[]) => {
  const p = Math.min(...prices);
  return p ? `from ₦${(p / 100).toLocaleString("en-US")}` : "free entry";
};

export default async function EventsPage() {
  const events = await upcomingEvents().catch(() => []);
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[clamp(26px,4vw,40px)] font-extrabold">Events &amp; tickets</h1>
          <p className="m-0 max-w-2xl text-body">Big-match screenings, viewing centres, concerts and comedy. Pay from your wallet and get your ticket code at once.</p>
        </div>
        {events.length === 0 ? (
          <p className="m-0 rounded-xl border border-line bg-card p-6 text-body">No events on sale right now. Check back soon.</p>
        ) : (
          <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((e) => (
              <li key={e.id}>
                <Link href={`/events/${e.id}`} className="flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-card text-ink no-underline hover:border-orange">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {e.image ? <img src={e.image} alt="" className="aspect-[16/9] w-full object-cover" loading="lazy" /> : <div className="grid aspect-[16/9] place-items-center bg-[linear-gradient(135deg,#1e1b4b,#7c2d12)] text-4xl">🎟️</div>}
                  <span className="flex flex-col gap-1 p-4">
                    <strong className="text-lg">{e.title}</strong>
                    <span className="text-sm text-muted">
                      {when(e.startsAt)} · {e.venue}, {e.city}
                    </span>
                    <span className="text-sm font-bold text-orange">{from(e.types.map((t) => t.price))}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
