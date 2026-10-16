import { cn } from "@/components/ui/cn";

/** How a team is shown: a national flag, or a club jersey in its colours. Worked out on the server (src/server/teamlook.ts). */
export type TeamLook = { flag?: string | null; kit?: [string, string] | null };

/** A country flag from /public/flags (3:2), loaded only when it comes into view. */
export function Flag({ code, height = 12, className }: { code: string; height?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny static SVGs; next/image would only add work here
    <img src={`/flags/${code}.svg`} alt="" width={Math.round(height * 1.5)} height={height} loading="lazy" decoding="async" className={cn("inline-block flex-none rounded-[2px] object-cover ring-1 ring-black/15", className)} />
  );
}

/** A football shirt in two colours: body in the first, collar and sleeve cuffs in the second. */
export function Jersey({ kit, size = 18, className }: { kit: [string, string]; size?: number; className?: string }) {
  const [body, trim] = kit;
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden className={cn("flex-none", className)}>
      <path d="M10.5 3 4 6.2 1 12.5l4.6 2.3L7.5 12v17h17V12l1.9 2.8 4.6-2.3-3-6.3L21.5 3c-1 2.6-3 4.2-5.5 4.2S11.5 5.6 10.5 3Z" fill={body} stroke="rgb(0 0 0 / 0.35)" strokeWidth="0.8" strokeLinejoin="round" />
      <path d="M10.5 3c1 2.6 3 4.2 5.5 4.2s4.5-1.6 5.5-4.2" fill="none" stroke={trim} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M1.9 10.6 6.5 12.9M30.1 10.6 25.5 12.9" stroke={trim} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M7.5 27.6h17" stroke={trim} strokeWidth="1.2" opacity="0.8" />
    </svg>
  );
}

/** The flag when the team is a country, else the jersey, else nothing. */
export function TeamMark({ look, size = 18, className }: { look?: TeamLook | null; size?: number; className?: string }) {
  if (look?.flag) return <Flag code={look.flag} height={Math.round(size * 0.7)} className={className} />;
  if (look?.kit) return <Jersey kit={look.kit} size={size} className={className} />;
  return null;
}
