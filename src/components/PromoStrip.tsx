import { FaFire } from "react-icons/fa6";
import { describePromo, type Promo } from "@/server/promotions";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Promotions running now (Admin → Promotions), as banners. */
export function PromoStrip({ promos, dark }: { promos: Promo[]; dark?: boolean }) {
  if (!promos.length) return null;
  return (
    <section aria-label="Promotions running now" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-3">
      {promos.map((p) => (
        <div key={p.id} className={`relative overflow-hidden rounded-xl bg-gradient-to-r from-[#3a1a00] via-[#5a2a00] to-[#0b1a3a] px-4 py-3 text-white ring-1 ${dark ? "ring-white/10" : "ring-orange/40"}`}>
          <span className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-[.14em] text-orange">
            <FaFire aria-hidden /> {p.kind === "acca_x" ? "ACCA BOOST BONANZA" : p.kind === "cashback" ? "CASHBACK" : "SPECIAL"}
          </span>
          <span className="block text-base font-extrabold">{p.title}</span>
          <span className="block text-sm text-gray-200">{p.banner || describePromo(p)}</span>
          <span className="mt-1 block text-[11px] text-gray-400">
            {p.banner ? `${describePromo(p)}. ` : ""}Until {when(p.endsAt)}. 18+ only.
          </span>
        </div>
      ))}
    </section>
  );
}
