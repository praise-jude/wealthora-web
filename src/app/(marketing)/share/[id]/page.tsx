import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { formatOdds, K } from "@/lib/betting";
import { formatMoney } from "@/lib/format";
import { site } from "@/lib/site";
import { getCurrentUser } from "@/server/auth";
import { getShare } from "@/server/shares";

export const dynamic = "force-dynamic";
const money = (kobo: number) => formatMoney(kobo / K, "NGN", 2);

export async function generateMetadata({ params }: PageProps<"/share/[id]">): Promise<Metadata> {
  const share = await getShare((await params).id);
  if (!share) return { title: "Ticket not found", robots: { index: false } };
  const title = share.status === "won" ? `${share.by} won on ${site.name}` : `${share.by}'s ${share.legs.length > 1 ? `${share.legs.length}-pick accumulator` : "pick"} at ${formatOdds(share.odds)}`;
  const description = share.code ? `Load the same picks with booking code ${share.code}. 18+ only.` : `Join ${share.by} on ${site.name}. 18+ only.`;
  return { title, description, robots: { index: false }, openGraph: { title, description }, twitter: { card: "summary_large_image", title, description } };
}

const legTone: Record<string, string> = { won: "text-success", lost: "text-danger", void: "text-muted", cashed: "text-muted" };

/** A shared ticket. Anyone with the link can see it; it never shows who the member is beyond a first name and initial. */
export default async function SharePage({ params }: PageProps<"/share/[id]">) {
  const { id } = await params;
  const share = await getShare(id);
  if (!share) notFound();
  const user = await getCurrentUser();
  const join = `/sign-up?ref=${encodeURIComponent(share.referralCode)}`;

  return (
    <section className="bg-page px-[clamp(20px,4vw,80px)] py-[clamp(40px,6vw,80px)]">
      <div className="mx-auto flex max-w-[640px] flex-col gap-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/share/${id}/ticket.png`} alt={`Ticket shared by ${share.by}`} width={1200} height={630} className="h-auto w-full rounded-2xl shadow-card" />

        <div className="flex flex-col gap-1">
          <h1 className="m-0 text-2xl font-extrabold">
            {share.status === "won" ? `${share.by} won!` : `${share.by}'s ${share.legs.length > 1 ? "accumulator" : "pick"}`}
          </h1>
          <p className="m-0 text-sm text-body">
            Total odds <strong className="text-ink">{formatOdds(share.odds)}</strong>
            {share.stake !== null && <> · stake {money(share.stake)}</>}
            {share.result !== null && <> · {share.status === "open" ? "pays" : "paid"} {money(share.result)}</>}
            {share.demo && " · played with demo money"}
          </p>
        </div>

        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {share.legs.map((l, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3 rounded-lg border border-line bg-card px-4 py-3 text-sm">
              <span className="min-w-0">
                {l.label}
                {l.status !== "open" && <span className={`ml-2 text-xs font-semibold ${legTone[l.status] ?? "text-muted"}`}>{l.status === "void" ? "cancelled" : l.status}</span>}
              </span>
              <span className="font-bold tabular-nums">{formatOdds(l.odds)}</span>
            </li>
          ))}
        </ul>

        {share.code ? (
          <div className="flex flex-col gap-3 rounded-2xl bg-black p-6 text-white">
            <span className="text-sm text-gray-300">Back the same picks with booking code</span>
            <span className="font-mono text-3xl font-extrabold tracking-[0.25em] text-orange">{share.code}</span>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href={user ? `/dashboard/sports?code=${share.code}` : join} size="lg">
                {user ? "Load these picks" : "Join and load these picks"}
              </ButtonLink>
            </div>
            <span className="text-xs text-gray-400">Odds are set when you place your own bet and may have changed.</span>
          </div>
        ) : (
          !user && (
            <div className="flex flex-col items-start gap-3 rounded-2xl bg-black p-6 text-white">
              <span className="text-lg font-bold">Bet on the matches you follow</span>
              <ButtonLink href={join} size="lg">
                Join {site.name}
              </ButtonLink>
            </div>
          )
        )}
        <p className="m-0 text-xs text-muted">18+ only. Betting can be addictive. Bet only what you can afford to lose.</p>
      </div>
    </section>
  );
}
