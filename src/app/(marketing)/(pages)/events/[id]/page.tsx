import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BuyTickets } from "@/components/BuyTickets";
import { site } from "@/lib/site";
import { clockNow } from "@/lib/virtual";
import { getCurrentUser } from "@/server/auth";
import { eventById } from "@/server/eventtickets";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const e = await eventById((await params).id).catch(() => null);
  return e ? { title: `${e.title}: tickets`, description: `${e.title} at ${e.venue}, ${e.city}. Buy tickets on ${site.name}.`, alternates: { canonical: `${site.url}/events/${e.id}` } } : { title: "Event" };
}

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9]{1,40}$/.test(id)) notFound();
  const [e, me] = await Promise.all([eventById(id).catch(() => null), getCurrentUser().catch(() => null)]);
  if (!e) notFound();
  const when = new Date(e.startsAt).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-[760px] flex-col gap-5">
        <Link href="/events" className="text-sm">
          ← All events
        </Link>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {e.image && <img src={e.image} alt="" className="w-full rounded-2xl object-cover" />}
        <div className="flex flex-col gap-1">
          <h1 className="m-0 text-[clamp(24px,4vw,36px)] font-extrabold">{e.title}</h1>
          <p className="m-0 text-body">
            {when} · {e.venue}, {e.city}
          </p>
        </div>
        {e.description && <p className="m-0 whitespace-pre-line text-body">{e.description}</p>}
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
          <h2 className="m-0 text-lg font-extrabold">Tickets</h2>
          {e.status === "on_sale" && Date.parse(e.startsAt) > clockNow() ? (
            <BuyTickets eventId={e.id} types={e.types} signedIn={Boolean(me)} />
          ) : (
            <p className="m-0 text-sm text-muted">{e.status === "cancelled" ? "This event was cancelled; every ticket was refunded." : "Ticket sales have closed."}</p>
          )}
          <p className="m-0 text-xs text-muted">Each ticket has its own code (and QR code) in Dashboard → Events &amp; Tickets. Show it at the door; it works once.</p>
        </div>
      </div>
    </section>
  );
}
