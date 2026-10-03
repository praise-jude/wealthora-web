import type { ReactNode } from "react";
import { Card } from "./Card";

export function MetricCard({
  label,
  value,
  note,
  icon,
  noteClassName = "text-muted",
}: {
  label: ReactNode;
  value: ReactNode;
  note?: ReactNode;
  icon?: ReactNode;
  noteClassName?: string;
}) {
  return (
    <Card className="flex flex-col gap-2 p-5">
      <div className="flex items-center gap-2 text-[13px] text-muted">
        {icon}
        {label}
      </div>
      <span className="text-[22px] font-extrabold">{value}</span>
      {note && <span className={`text-xs ${noteClassName}`}>{note}</span>}
    </Card>
  );
}
