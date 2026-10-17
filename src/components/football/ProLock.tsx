import Link from "next/link";
import { FaGem, FaLock } from "react-icons/fa6";

/** Shown in place of a Live Scores Pro section for members without AI Tips Pro. */
export function ProLock({ what }: { what: string }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-orange/50 bg-orange-tint p-5">
      <span className="flex items-center gap-2 text-sm font-extrabold text-ink">
        <FaLock aria-hidden className="text-orange" /> {what} come with AI Tips Pro
      </span>
      <span className="text-sm text-body">
        Pro unlocks the full Live Scores: yesterday&apos;s and tomorrow&apos;s matches, every league table, top scorers and the daily football news, plus 10 extra AI tips a day,
        the Pro accumulator and the private Telegram channel. Today&apos;s live scores stay free for everyone.
      </span>
      <Link href="/dashboard/tips-pro" className="inline-flex h-10 items-center gap-2 rounded-lg bg-orange px-4 text-sm font-bold text-white no-underline hover:bg-blue">
        <FaGem aria-hidden /> Get AI Tips Pro
      </Link>
    </div>
  );
}
