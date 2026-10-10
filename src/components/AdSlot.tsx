import Link from "next/link";
import { adFor, type AdSlotKey } from "@/server/ads";
import { gameOff } from "@/server/gamecontrols";

/** A paid advert for one spot (they take turns), or an "advertise here" box while the spot is free. */
export async function AdSlot({ slot, className = "" }: { slot: AdSlotKey; className?: string }) {
  if (await gameOff("advertise").catch(() => true)) return null;
  const ad = await adFor(slot).catch(() => null);
  if (!ad)
    return (
      <Link href="/advertise" prefetch={false} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-line bg-card px-4 py-3 text-sm text-muted no-underline hover:border-orange ${className}`}>
        <span>
          <strong className="text-ink">Your business here.</strong> Reach thousands of football fans every week.
        </span>
        <span className="font-bold text-orange">Advertise →</span>
      </Link>
    );
  return (
    <aside aria-label="Sponsored" className={`flex flex-col gap-1 ${className}`}>
      <a href={`/ad/${ad.id}`} target="_blank" rel="sponsored noopener" className="block overflow-hidden rounded-xl border border-line bg-card no-underline">
        {/* eslint-disable-next-line @next/next/no-img-element -- uploaded banners are served from /media */}
        <img src={ad.image} alt={ad.headline ?? ad.business} className="block max-h-[180px] w-full object-cover" loading="lazy" />
        {ad.headline && <span className="block px-4 py-2 text-sm font-semibold text-ink">{ad.headline}</span>}
      </a>
      <span className="text-[11px] text-muted">
        Sponsored · {ad.business} ·{" "}
        <Link href="/advertise" prefetch={false} className="text-muted">
          Advertise here
        </Link>
      </span>
    </aside>
  );
}
