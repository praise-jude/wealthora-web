import type { Metadata } from "next";
import { BroadcastForm } from "@/components/admin/BroadcastForm";
import { KycReminderForm } from "@/components/admin/KycReminderForm";
import { getKycReminder } from "@/server/kycreminder";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { activeMembers, kycUnfinished } from "@/server/broadcast";
import { mailConfigured } from "@/server/mail";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  await requireAdmin("content.manage");
  const [members, kyc, reminder] = await Promise.all([
    activeMembers(),
    kycUnfinished(),
    getKycReminder(),
  ]);
  return (
    <>
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Send a message to members</CardTitle>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Messages appear in each member&apos;s Notifications and as the unread
          dot in their dashboard, and by email when you tick it. Use them for
          announcements, a maintenance window or a KYC reminder. Never ask
          members for passwords or codes.
        </p>
        <BroadcastForm
          members={members.length}
          kycCount={kyc.length}
          emailReady={mailConfigured()}
        />
      </Card>
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Automatic KYC reminder</CardTitle>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Sent by itself to members who joined over a day ago and still have to
          do KYC: the first one straight away, then again every few days, up to
          the number you set. Write it in your own words.
        </p>
        <KycReminderForm
          value={reminder}
          waiting={kyc.length}
          emailReady={mailConfigured()}
        />
      </Card>
    </>
  );
}
