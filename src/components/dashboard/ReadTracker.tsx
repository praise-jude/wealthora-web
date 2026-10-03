"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FaCheck, FaCircleCheck, FaCoins } from "react-icons/fa6";
import { beginReading, claimReadingReward, type ReadingState } from "@/app/actions/articles";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";

/**
 * Sits at the end of an article. The reward unlocks when (1) the minimum reading time has passed and (2) the reader reached
 * the end. The time check that actually counts runs on the server; this just guides the reader.
 */
export function ReadTracker({ articleId, points, naira, alreadyEarned }: { articleId: string; points: number; naira: number; alreadyEarned: boolean }) {
  const [session, setSession] = useState<ReadingState | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [atEnd, setAtEnd] = useState(false);
  const [claim, setClaim] = useState<{ state: "idle" | "busy" | "done" | "error"; message?: string }>({ state: alreadyEarned ? "done" : "idle", message: alreadyEarned ? "You've already earned the points for this article." : undefined });
  const endRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // Start a reading session (the clock lives on the server).
  useEffect(() => {
    if (alreadyEarned) return;
    let live = true;
    beginReading(articleId)
      .then((s) => live && setSession(s))
      .catch(() => live && setSession({ ok: false, error: "We couldn't start your reading session. Refresh the page.", rewarded: false, points: 0, naira: 0, minSeconds: 0, limitReached: false }));
    return () => {
      live = false;
    };
  }, [articleId, alreadyEarned]);

  // Count only the seconds the tab is actually visible.
  useEffect(() => {
    if (alreadyEarned) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") setSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [alreadyEarned]);

  // Has the reader scrolled to the end of the article?
  useEffect(() => {
    const el = endRef.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setAtEnd(true), { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const min = session?.minSeconds ?? 0;
  const remaining = Math.max(0, min - seconds);
  const ready = !!session?.ok && remaining === 0 && atEnd && !session.limitReached;
  const pct = min ? Math.min(100, Math.round((seconds / min) * 100)) : 0;

  async function onClaim() {
    setClaim({ state: "busy" });
    try {
      const r = await claimReadingReward(articleId);
      if (r.ok) {
        setClaim({ state: "done", message: r.message });
        router.refresh();
      } else {
        setClaim({ state: "error", message: r.error });
        if (r.waitSeconds) setSeconds(() => Math.max(0, min - r.waitSeconds!)); // stay in step with the server clock
      }
    } catch {
      setClaim({ state: "error", message: "Couldn't reach the server. Please try again." });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div ref={endRef} aria-hidden className="h-px" />
      <div className="flex flex-col gap-4 rounded-lg border border-line bg-card p-5 shadow-card">
        {claim.state === "done" ? (
          <div className="flex flex-col gap-3">
            <p role="status" className="m-0 flex items-start gap-2.5 text-[15px] font-semibold text-success">
              <FaCircleCheck className="mt-0.5 flex-none" aria-hidden />
              {claim.message}
            </p>
            <Link href="/dashboard/read-and-earn" className="w-fit font-semibold">
              ← Back to more articles
            </Link>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid size-10 place-items-center rounded-full bg-orange-tint text-orange" aria-hidden>
                  <FaCoins />
                </span>
                <div className="flex flex-col leading-tight">
                  <span className="text-sm font-bold">
                    Earn {points} points <span className="font-normal text-muted">(₦{naira.toLocaleString("en-NG")})</span>
                  </span>
                  <span className="text-xs text-muted">Read to the end to unlock your reward</span>
                </div>
              </div>
              <Button onClick={onClaim} disabled={!ready || claim.state === "busy"} size="sm" className="hover:scale-100">
                {claim.state === "busy" ? "Saving…" : `Claim ${points} points`}
              </Button>
            </div>

            {session?.limitReached ? (
              <p className="m-0 rounded-md bg-orange-tint px-3 py-2 text-sm text-warning">You&apos;ve reached today&apos;s reading limit. Come back tomorrow for new articles.</p>
            ) : (
              <>
                <div className="h-1.5 overflow-hidden rounded-full bg-page" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Reading time">
                  <div className="h-full bg-orange transition-[width] duration-1000 ease-linear" style={{ width: `${pct}%` }} />
                </div>
                <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-xs">
                  <li className={cn("flex items-center gap-1.5", remaining === 0 ? "text-success" : "text-muted")}>
                    {remaining === 0 ? <FaCheck aria-hidden /> : <span className="inline-block w-3 text-center">○</span>}
                    {remaining === 0 ? "Reading time done" : `Keep reading · ${remaining}s`}
                  </li>
                  <li className={cn("flex items-center gap-1.5", atEnd ? "text-success" : "text-muted")}>
                    {atEnd ? <FaCheck aria-hidden /> : <span className="inline-block w-3 text-center">○</span>}
                    {atEnd ? "Reached the end" : "Scroll to the end"}
                  </li>
                </ul>
              </>
            )}
            {session && !session.ok && <p role="alert" className="m-0 text-sm text-danger">{session.error}</p>}
            {claim.state === "error" && (
              <p role="alert" className="m-0 text-sm text-danger">
                {claim.message}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
