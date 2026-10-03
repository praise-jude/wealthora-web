import type { Metadata } from "next";
import { FaRegBell } from "react-icons/fa6";
import { markAllNotificationsRead } from "@/app/actions/notifications";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn } from "@/components/ui/cn";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { list, Q } from "@/server/appwrite";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const user = await requireUser();
  const { rows: items } = await list<{ title: string; body: string; read_at: string | null; created_at: string }>("notifications", [Q.equal("user_id", user.id), Q.desc("created_at"), Q.limit(100)]);
  const unread = items.some((n) => !n.read_at);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-2xl font-extrabold">Notifications</h1>
        {unread && (
          <form action={markAllNotificationsRead}>
            <Button type="submit" variant="outline" size="sm" className="hover:scale-100">
              Mark all as read
            </Button>
          </form>
        )}
      </div>
      {items.length === 0 ? (
        <EmptyState icon={<FaRegBell />} title="No notifications yet" body="Deposits, verification updates and withdrawal decisions will appear here." />
      ) : (
        <Card className="p-[22px]">
          <ul className="m-0 list-none p-0">
            {items.map((n) => (
              <li key={n.$id} className="flex gap-3 border-t border-line-soft py-3 first:border-t-0">
                <span className={cn("mt-1.5 size-2 flex-none rounded-full", n.read_at ? "bg-transparent" : "bg-orange")} aria-label={n.read_at ? undefined : "Unread"} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-semibold">{n.title}</span>
                  <span className="text-sm text-body">{n.body}</span>
                  <span className="text-xs text-muted">{formatDateTime(n.created_at)}</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
