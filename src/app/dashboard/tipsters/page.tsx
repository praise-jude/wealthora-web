import type { Metadata } from "next";
import Link from "next/link";
import { TipsterToggle } from "@/components/dashboard/SocialButtons";
import { Card, CardTitle } from "@/components/ui/Card";
import { get } from "@/server/appwrite";
import { requireUser } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { topTipsters } from "@/server/tipsters";

export const metadata: Metadata = { title: "Tipsters" };

export default async function TipstersPage() {
  const user = await requireUser();
  const real = (await getSettings()).realBetting;
  const [me, top] = await Promise.all([get<{ tipster: boolean | null }>("users", user.id), topTipsters(real ? "real" : "demo")]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Tipsters</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Follow the members with the best record over the last 30 days and copy their bets into your own slip before kick-off. Tipsters&apos; stakes are never shown.
        </p>
      </div>
      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex max-w-xl flex-col gap-1">
          <span className="font-bold">{me?.tipster ? "You're a public tipster" : "Share your bets with everyone"}</span>
          <span className="text-sm text-body">
            Public tipsters show their picks, odds and results (first name and initial only, never stakes). Followers get a notification when you bet.
          </span>
        </div>
        <TipsterToggle on={Boolean(me?.tipster)} />
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>Top tipsters · last 30 days</CardTitle>
        {top.length === 0 ? (
          <p className="m-0 text-sm text-muted">No tipster has 5 settled bets in the last 30 days yet. Be the first.</p>
        ) : (
          <ol className="m-0 flex list-none flex-col gap-2 p-0">
            {top.map((t, i) => (
              <li key={t.id}>
                <Link href={`/dashboard/tipsters/${t.id}`} prefetch={false} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-field px-4 py-3 text-sm text-ink no-underline hover:ring-1 hover:ring-orange">
                  <span className="flex items-center gap-3 font-bold">
                    <span className="w-6 text-muted">{i + 1}</span>
                    {t.name}
                  </span>
                  <span className="flex flex-wrap gap-4 text-xs tabular-nums">
                    <span className={t.roi >= 0 ? "font-bold text-success" : "font-bold text-danger"}>
                      {t.roi >= 0 ? "+" : ""}
                      {(t.roi * 100).toFixed(1)}% return
                    </span>
                    <span>
                      {t.wins}/{t.bets} won
                    </span>
                    <span className="text-muted">{t.followers} follower{t.followers === 1 ? "" : "s"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </>
  );
}
