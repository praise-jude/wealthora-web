import Link from "next/link";
import { FaHand } from "react-icons/fa6";
import { formatDateTime } from "@/lib/format";

/** Shown while a time-out or self-exclusion is running. Hidden otherwise. */
export function RgNotice({ until, kind }: { until: string | null; kind: "timeout" | "exclusion" | null }) {
  if (!until) return null;
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-peach bg-orange-tint px-5 py-4 dark:border-orange/30">
      <div className="flex items-center gap-3">
        <FaHand className="flex-none text-xl text-orange" aria-hidden />
        <div className="flex flex-col">
          <span className="text-sm font-bold">{kind === "exclusion" ? "Your self-exclusion is running" : "You are taking a time-out"}</span>
          <span className="text-[13px] text-body">You can&apos;t bet or deposit until {formatDateTime(until)}. You can still withdraw your money and cash out open bets.</span>
        </div>
      </div>
      <Link href="/dashboard/limits" className="text-sm font-semibold">
        Safer gambling →
      </Link>
    </div>
  );
}
