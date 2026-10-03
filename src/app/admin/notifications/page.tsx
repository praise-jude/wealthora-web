import type { Metadata } from "next";
import { BroadcastForm } from "@/components/admin/BroadcastForm";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "Notifications" };

export default async function AdminNotificationsPage() {
  await requireAdmin("content.manage");
  return (
    <Card className="flex flex-col gap-4 p-5">
      <CardTitle>Send a notification</CardTitle>
      <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
        Messages appear in each member&apos;s Notifications and as the unread dot in their dashboard. Use them for announcements like a new property or a maintenance window. Never ask members for passwords or codes.
      </p>
      <BroadcastForm />
    </Card>
  );
}
