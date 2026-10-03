import { FaLocationDot } from "react-icons/fa6";
import { PropertyImage } from "@/components/ui/ImagePlaceholder";
import type { FeaturedProperty } from "@/server/queries/landing";

export function PropertyCard({ p }: { p: FeaturedProperty }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-lg border border-line bg-card shadow-card transition-transform duration-300 hover:-translate-y-1">
      <div className="relative h-[200px]">
        <PropertyImage src={p.imageUrl} alt={`${p.name}, ${p.location}`} className="h-full w-full" />
        <span className="absolute left-3 top-3 rounded-full bg-white px-3 py-1 text-xs font-semibold text-gray-800">{p.status}</span>
      </div>
      <div className="flex flex-col gap-3.5 p-5">
        <div className="flex flex-col gap-1">
          <h3 className="m-0 text-lg font-bold">{p.name}</h3>
          <span className="flex items-center gap-1.5 text-[13px] text-muted">
            <FaLocationDot aria-hidden />
            {p.location} · {p.type}
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <div
            className="h-1.5 overflow-hidden rounded-full bg-page"
            role="progressbar"
            aria-valuenow={p.fundedPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${p.name} funding progress`}
          >
            <div className="h-full bg-orange" style={{ width: `${p.fundedPct}%` }} />
          </div>
          <div className="flex justify-between text-xs text-muted">
            <span>{p.fundedPct}% funded</span>
            <span>{p.unitsLeft.toLocaleString("en-US")} units left</span>
          </div>
        </div>
        <dl className="m-0 grid grid-cols-2 gap-3 border-t border-line pt-3.5">
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted">Minimum</dt>
            <dd className="m-0 font-bold">{p.minimum}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs text-muted">Period</dt>
            <dd className="m-0 font-bold">{p.periodMonths} months</dd>
          </div>
        </dl>
      </div>
    </article>
  );
}
