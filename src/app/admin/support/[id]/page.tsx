import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReplyForm, TicketStatusButton } from "@/components/SupportForms";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Thread } from "@/components/Thread";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { requireAdmin } from "@/server/auth";
import { ticketThread } from "@/server/queries/support";

export const metadata: Metadata = { title: "Support request" };

export default async function AdminTicketPage({ params }: PageProps<"/admin/support/[id]">) {
  await requireAdmin("support.manage");
  const { id } = await params;
  const data = await ticketThread(id);
  if (!data) notFound();
  const { ticket, messages } = data;

  return (
    <>
      <Link prefetch={false} href="/admin/support" className="w-fit text-sm font-semibold">
        ← All requests
      </Link>
      {ticket.status !== "closed" && <AutoRefresh />}
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="m-0 min-w-0 flex-1 basis-60 text-xl font-extrabold">{ticket.subject}</h2>
          <StatusBadge tone={ticket.status === "closed" ? "neutral" : ticket.status === "answered" ? "success" : "warning"}>{ticket.status}</StatusBadge>
          <TicketStatusButton id={id} status={ticket.status} />
        </div>
        <p className="m-0 text-xs text-muted">
          <Link prefetch={false} href={`/admin/users/${ticket.userId}`}>
            {ticket.member}
          </Link>{" "}
          · {ticket.email} · {ticket.category} · updated {ticket.updated}
        </p>
        <Thread messages={messages} />
        <div className="border-t border-line pt-4">
          <ReplyForm id={id} mode="admin" />
        </div>
      </Card>
    </>
  );
}
