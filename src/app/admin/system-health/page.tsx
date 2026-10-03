import type { Metadata } from "next";
import { SystemHealthGrid } from "@/components/admin/SystemHealthGrid";
import { Card } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { systemHealth } from "@/server/queries/admin";

export const metadata: Metadata = { title: "System Health" };

export default async function SystemHealthPage() {
  await requireAdmin("health.read");
  const items = await systemHealth();

  return (
    <Card className="flex flex-col gap-4 p-5">
      <SystemHealthGrid items={items} />
      <p className="m-0 text-xs leading-relaxed text-muted">
        &quot;Not configured&quot; means the provider&apos;s key is missing from the server environment (see .env.example). Payment providers also show
        Degraded when they had failed transactions in the last 24 hours.
      </p>
    </Card>
  );
}
