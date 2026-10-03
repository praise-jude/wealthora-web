import type { ReactNode } from "react";

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-line bg-card px-6 py-14 text-center">
      <div className="grid size-12 place-items-center rounded-lg bg-orange-tint text-xl text-orange">{icon}</div>
      <h2 className="m-0 text-lg font-bold">{title}</h2>
      <p className="m-0 max-w-md text-sm leading-relaxed text-body">{body}</p>
      {action}
    </div>
  );
}
