import type { Metadata } from "next";
import { Card } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { listAudit } from "@/server/queries/admin";

export const metadata: Metadata = { title: "Audit Logs" };

export default async function AuditLogsPage() {
  await requireAdmin("audit.read");
  const rows = await listAudit(300);

  return (
    <Card className="flex flex-col p-5">
      <p className="m-0 mb-3 text-xs text-muted">Append-only. Entries cannot be edited or deleted. Showing the latest {rows.length}.</p>
      <ul className="m-0 list-none p-0">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-col gap-0.5 border-t border-line-soft py-2.5 text-[13px] sm:flex-row sm:gap-3">
            <time className="flex-none font-mono text-muted sm:w-40">{a.when}</time>
            <span className="flex-1 leading-normal">
              <strong>{a.actor}</strong> {a.action}
              {a.reason && <span className="block text-xs text-muted">Reason: {a.reason}</span>}
            </span>
            {a.ip && <span className="flex-none font-mono text-xs text-muted">{a.ip}</span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}
