import type { Metadata } from "next";
import { Approx } from "@/components/Approx";
import Link from "next/link";
import { FaLocationDot } from "react-icons/fa6";
import { Card } from "@/components/ui/Card";
import { PropertyImage } from "@/components/ui/ImagePlaceholder";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { listMarket } from "@/server/queries/market";

export const metadata: Metadata = { title: "Explore" };

const label: Record<string, [Tone, string]> = {
  opening_soon: ["info", "Opening soon"],
  funding: ["success", "Funding"],
  funded: ["warning", "Fully funded"],
  closed: ["neutral", "Closed"],
};

export default async function ExplorePage() {
  await requireUser();
  const list = await listMarket();

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Explore properties</h1>
      <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
       Funds are tracked in a transparent ledger.
      </p>
      {list.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted">New properties are being prepared. Check back soon.</Card>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,290px),1fr))] gap-5">
          {list.map((p) => {
            const [tone, text] = label[p.status] ?? ["neutral", p.status];
            return (
              <Link key={p.id} prefetch={false} href={`/dashboard/explore/${p.slug}`} className="group block text-ink hover:text-ink">
                <article className="flex h-full flex-col overflow-hidden rounded-lg border border-line bg-card shadow-card transition-transform duration-300 group-hover:-translate-y-1">
                  <div className="relative h-[190px]">
                    <PropertyImage src={p.imageUrl} alt={`${p.name}, ${p.location}`} className="h-full w-full" />
                    <span className="absolute left-3 top-3">
                      <StatusBadge tone={tone}>{text}</StatusBadge>
                    </span>
                  </div>
                  <div className="flex flex-col gap-3 p-5">
                    <div className="flex flex-col gap-1">
                      <h2 className="m-0 text-lg font-bold">{p.name}</h2>
                      <span className="flex items-center gap-1.5 text-[13px] text-muted">
                        <FaLocationDot aria-hidden />
                        {p.location} · {p.type}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-page" role="progressbar" aria-valuenow={p.fundedPct} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.name} funding progress`}>
                      <div className="h-full bg-orange" style={{ width: `${p.fundedPct}%` }} />
                    </div>
                    <div className="flex justify-between text-xs text-muted">
                      <span>{p.fundedPct}% funded</span>
                      <span>{p.unitsLeft.toLocaleString("en-US")} units left</span>
                    </div>
                    <dl className="m-0 grid grid-cols-3 gap-2 border-t border-line pt-3 text-sm">
                      <div>
                        <dt className="text-xs text-muted">From</dt>
                        <dd className="m-0 font-bold">
                          {formatMoney(p.minimum, p.currency)}
                          <Approx amount={p.minimum} from={p.currency} className="block text-[11px] font-normal text-muted" />
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">Period</dt>
                        <dd className="m-0 font-bold">{p.periodMonths} mo</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">Target</dt>
                        <dd className="m-0 font-bold">{p.targetPct}%</dd>
                      </div>
                    </dl>
                  </div>
                </article>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
