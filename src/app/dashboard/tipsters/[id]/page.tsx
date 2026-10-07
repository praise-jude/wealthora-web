import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CopyBetButton, FollowButton } from "@/components/dashboard/SocialButtons";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatOdds } from "@/lib/betting";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { tipsterProfile } from "@/server/tipsters";

export const metadata: Metadata = { title: "Tipster" };

export default async function TipsterPage({ params }: PageProps<"/dashboard/tipsters/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  const real = (await getSettings()).realBetting;
  const p = /^[a-zA-Z0-9]{1,40}$/.test(id) ? await tipsterProfile(id, user.id, real ? "real" : "demo") : null;
  if (!p) notFound();

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h1 className="m-0 text-2xl font-extrabold">{p.name}</h1>
          <span className="text-sm text-muted">{p.followers} follower{p.followers === 1 ? "" : "s"}</span>
        </div>
        {id !== user.id && <FollowButton tipsterId={id} following={p.following} />}
      </div>
      {p.bets.length === 0 ? (
        <p className="m-0 text-sm text-muted">No bets yet.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {p.bets.map((b) => (
            <li key={b.id}>
              <Card className="flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted">
                    {b.legs.length > 1 ? `Accumulator · ${b.legs.length} picks` : "Single"} · odds {formatOdds(b.odds)} · {formatDateTime(b.createdAt)}
                  </span>
                  <StatusBadge tone={b.status === "won" ? "success" : b.status === "lost" ? "danger" : b.status === "cashed" ? "neutral" : "info"}>
                    {b.status === "open" ? "Open" : b.status === "cashed" ? "Cashed out" : b.status === "won" ? "Won" : "Lost"}
                  </StatusBadge>
                </div>
                {b.legs.map((l, i) => (
                  <span key={i} className="flex justify-between gap-3 text-sm">
                    <span>
                      {l.status === "won" ? "✓ " : l.status === "lost" ? "✗ " : ""}
                      {l.label}
                    </span>
                    <span className="font-semibold tabular-nums">{formatOdds(l.odds)}</span>
                  </span>
                ))}
                {b.copyable && id !== user.id && <CopyBetButton betId={b.id} />}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
