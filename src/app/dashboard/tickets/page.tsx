import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireUser } from "@/server/auth";
import { myTickets, upcomingEvents } from "@/server/eventtickets";

export const metadata: Metadata = { title: "Events & Tickets" };
export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default async function TicketsPage() {
  const user = await requireUser();
  const [tickets, events] = await Promise.all([myTickets(user.id), upcomingEvents().catch(() => [])]);
  const qr = await Promise.all(tickets.map((t) => (t.status === "valid" ? QRCode.toDataURL(t.code, { margin: 1, width: 160 }) : Promise.resolve(null))));
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Events &amp; Tickets</h1>
        <p className="m-0 max-w-2xl text-sm text-body">Your tickets, with the code to show at the door. Each code works once.</p>
      </div>
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>On sale now</CardTitle>
        {events.length === 0 ? (
          <p className="m-0 text-sm text-muted">No events on sale right now.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {events.slice(0, 8).map((e) => (
              <li key={e.id}>
                <Link href={`/events/${e.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-field px-3 py-2 text-sm text-ink no-underline hover:text-orange">
                  <strong>{e.title}</strong>
                  <span className="text-xs text-muted">
                    {when(e.startsAt)} · {e.city}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>My tickets</CardTitle>
        {tickets.length === 0 ? (
          <p className="m-0 text-sm text-muted">No tickets yet.</p>
        ) : (
          <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
            {tickets.map((t, i) => (
              <li key={t.id} className={`flex items-center gap-3 rounded-xl border p-3 ${t.status === "valid" ? "border-orange" : "border-line opacity-70"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {qr[i] ? <img src={qr[i]!} alt={`QR code for ticket ${t.code}`} width={96} height={96} className="rounded bg-white" /> : null}
                <span className="flex min-w-0 flex-col gap-0.5 text-sm">
                  <strong className="truncate">{t.event}</strong>
                  <span className="text-xs text-muted">
                    {t.type} · {when(t.startsAt)}
                  </span>
                  <span className="text-xs text-muted">{t.venue}</span>
                  <span className="font-mono text-lg font-extrabold tracking-widest">{t.code}</span>
                  <span className={`text-xs font-bold ${t.status === "valid" ? "text-success" : "text-muted"}`}>{t.status === "valid" ? "Valid" : t.status === "used" ? "Used" : "Refunded"}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
