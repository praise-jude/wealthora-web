import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReplyForm } from "@/components/SupportForms";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Thread } from "@/components/Thread";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { requireUser } from "@/server/auth";
import { ticketThread } from "@/server/queries/support";

export const metadata: Metadata = { title: "Support request" };

export default async function SupportThreadPage({ params }: PageProps<"/dashboard/support/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const data = await ticketThread(id);
  if (!data || data.ticket.userId !== user.id) notFound();
  const { ticket, messages } = data;

  return (
    <>
      <Link prefetch={false} href="/dashboard/support" className="w-fit text-sm font-semibold">
        ← Support
      </Link>
      {ticket.status !== "closed" && <AutoRefresh every={8000} />}
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="m-0 min-w-0 flex-1 basis-60 text-xl font-extrabold">{ticket.subject}</h1>
          <StatusBadge tone={ticket.status === "closed" ? "neutral" : ticket.status === "answered" ? "success" : "warning"}>
            {ticket.status === "closed" ? "Closed" : ticket.status === "answered" ? "Answered" : "Waiting for us"}
          </StatusBadge>
        </div>
        <p className="m-0 text-xs text-muted">
          {ticket.category} · updated {ticket.updated}
        </p>
        <Thread messages={messages} />
        <div className="border-t border-line pt-4">
          <ReplyForm id={id} mode="member" />
        </div>
      </Card>
    </>
  );
}
