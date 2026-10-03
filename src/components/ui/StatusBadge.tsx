import { cn } from "./cn";

export type Tone = "success" | "warning" | "danger" | "info" | "neutral";

const tones: Record<Tone, string> = {
  success: "bg-success-tint text-success",
  warning: "bg-orange-tint text-warning",
  danger: "bg-danger-tint text-danger",
  info: "bg-blue-tint text-blue dark:text-series-actual",
  neutral: "bg-page text-body",
};

export function StatusBadge({ tone, children, dot, className }: { tone: Tone; children: React.ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[11px] font-bold", tones[tone], className)}>
      {dot && <span className="size-[7px] rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}
