import { cn } from "@/components/ui/cn";
import type { AdminOverview, HealthState } from "@/lib/types";

const healthDot: Record<HealthState, string> = { ok: "bg-success", degraded: "bg-warning-dot", down: "bg-danger" };

export function SystemHealthGrid({ items }: { items: AdminOverview["health"] }) {
  return (
    <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-2 p-0">
      {items.map((h) => (
        <li key={h.name} className="flex items-center gap-2.5 rounded-lg border border-line-soft px-3 py-2.5 text-[13px]">
          <span className={cn("size-2 flex-none rounded-full", healthDot[h.state])} aria-label={h.state} />
          <span className="flex-1">{h.name}</span>
          <span className="text-xs text-muted">{h.value}</span>
        </li>
      ))}
    </ul>
  );
}
