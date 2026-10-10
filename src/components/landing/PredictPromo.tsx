import Link from "next/link";
import { FaBullseye } from "react-icons/fa6";
import { photos } from "@/lib/data/photos";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { RoundView } from "@/server/predict";

/** "Predict & Win" on the home page while a round is taking picks: free rounds and real-money jackpot rounds. */
export function PredictPromo({ round, signedIn }: { round: RoundView; signedIn: boolean }) {
  const jackpot = round.entryFee > 0;
  const fee = formatMoney(round.entryFee / 100);
  return (
    <section aria-labelledby="predict-title" className="px-[clamp(20px,4vw,80px)] pt-[clamp(40px,6vw,72px)]">
      <div className="relative isolate mx-auto flex max-w-[1200px] flex-col gap-4 overflow-hidden rounded-2xl bg-black p-[clamp(24px,4vw,48px)] text-white shadow-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photos.football.header} alt="" loading="lazy" className="absolute inset-0 -z-20 size-full object-cover object-[50%_30%] sm:left-auto sm:w-[60%] sm:mask-[linear-gradient(to_right,transparent,black_30%)]" />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-black/95 via-black/70 to-black/30 sm:bg-linear-to-r sm:from-black sm:via-black/85 sm:to-transparent" />
        <span className="flex w-fit items-center gap-2 rounded-full bg-orange px-3 py-1 text-[11px] font-extrabold tracking-[.14em]">
          <FaBullseye aria-hidden /> {jackpot ? "JACKPOT" : "FREE TO PLAY"}
        </span>
        <h2 id="predict-title" className="m-0 max-w-[560px] text-[clamp(28px,3.5vw,40px)] font-extrabold leading-tight text-balance">
          Predict &amp; Win: {jackpot ? `${formatMoney(round.pool / 100)} jackpot` : round.prize}
          {round.sponsor ? ` · sponsored by ${round.sponsor}` : ""}
        </h2>
        <p className="m-0 max-w-[520px] leading-relaxed text-gray-200">
          Call the result of {round.matches.length} big matches: pick 1, X or 2 for each.{" "}
          {jackpot ? `${fee} to enter, and the pool grows with every entry.` : "No stake, no deposit."} Top scorers share the {jackpot ? "jackpot" : "prize"}. Picks close{" "}
          {formatDateTime(round.closesAt)}.
        </p>
        <Link
          href={signedIn ? "/dashboard/predict" : "/sign-up"}
          prefetch={false}
          className="inline-flex h-12 w-fit items-center rounded-full bg-orange px-7 font-bold text-white no-underline hover:bg-white hover:text-black"
        >
          {signedIn ? (jackpot ? `Enter for ${fee}` : "Make my predictions") : jackpot ? "Join and play" : "Join free and play"}
        </Link>
        <span className="text-xs text-gray-400">18+ only. One entry per member.</span>
      </div>
    </section>
  );
}
