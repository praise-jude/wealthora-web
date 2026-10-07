import Link from "next/link";
import { FaBullseye } from "react-icons/fa6";
import { photos } from "@/lib/data/photos";
import { formatDateTime } from "@/lib/format";
import type { RoundView } from "@/server/predict";

/** "Predict & Win" on the home page while a round is taking picks. Free to play, so it is the easiest way in for new visitors. */
export function PredictPromo({ round, signedIn }: { round: RoundView; signedIn: boolean }) {
  return (
    <section aria-labelledby="predict-title" className="px-[clamp(20px,4vw,80px)] pt-[clamp(40px,6vw,72px)]">
      <div className="relative isolate mx-auto flex max-w-[1200px] flex-col gap-4 overflow-hidden rounded-2xl bg-black p-[clamp(24px,4vw,48px)] text-white shadow-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photos.football.header} alt="" loading="lazy" className="absolute inset-0 -z-20 size-full object-cover object-[50%_30%] sm:left-auto sm:w-[60%] sm:mask-[linear-gradient(to_right,transparent,black_30%)]" />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-black/95 via-black/70 to-black/30 sm:bg-linear-to-r sm:from-black sm:via-black/85 sm:to-transparent" />
        <span className="flex w-fit items-center gap-2 rounded-full bg-orange px-3 py-1 text-[11px] font-extrabold tracking-[.14em]">
          <FaBullseye aria-hidden /> FREE TO PLAY
        </span>
        <h2 id="predict-title" className="m-0 max-w-[560px] text-[clamp(28px,3.5vw,40px)] font-extrabold leading-tight text-balance">
          Predict &amp; Win: {round.prize}
        </h2>
        <p className="m-0 max-w-[520px] leading-relaxed text-gray-200">
          Call the result of {round.matches.length} big matches. No stake, no deposit: just pick 1, X or 2 for each. Top scorers share the prize. Picks close{" "}
          {formatDateTime(round.closesAt)}.
        </p>
        <Link
          href={signedIn ? "/dashboard/predict" : "/sign-up"}
          prefetch={false}
          className="inline-flex h-12 w-fit items-center rounded-full bg-orange px-7 font-bold text-white no-underline hover:bg-white hover:text-black"
        >
          {signedIn ? "Make my predictions" : "Join free and play"}
        </Link>
        <span className="text-xs text-gray-400">18+ only. One entry per member.</span>
      </div>
    </section>
  );
}
