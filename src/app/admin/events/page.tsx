import type { Metadata } from "next";
import { EventsAdmin } from "@/components/admin/EventsAdmin";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { allEvents } from "@/server/eventtickets";

export const metadata: Metadata = { title: "Events" };
export const dynamic = "force-dynamic";

export default async function AdminEventsPage() {
  await requireAdmin("content.manage");
  const events = await allEvents();
  return (
    <Card className="flex flex-col gap-3 p-5">
      <CardTitle>Events &amp; tickets</CardTitle>
      <p className="m-0 text-sm text-body">
        List an event with its ticket types; members buy from their wallet at /events and get a code (and QR code) each. Check codes in at the door below. Cancelling refunds every unused ticket.
      </p>
      <EventsAdmin events={events} />
    </Card>
  );
}
