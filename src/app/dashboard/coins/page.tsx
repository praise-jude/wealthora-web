import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CoinShop } from "@/components/dashboard/CoinShop";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { coinState, SHOP } from "@/server/coins";
import { gameOff } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Wealth Coins" };
export const dynamic = "force-dynamic";

export default async function CoinsPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  if (await gameOff("coins")) redirect("/dashboard/rewards");
  if (!cfg.realBetting) redirect("/dashboard");
  const st = await coinState(user.id);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Wealth Coins</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Every ₦100 you stake on sports, virtuals or games earns you 1 Wealth Coin, win or lose. Swap your coins for free bets here. Coins never expire.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <CoinShop balance={st.balance} items={SHOP} />
        <Card className="flex flex-col gap-3 self-start p-5 text-sm">
          <CardTitle>How you stand</CardTitle>
          <dl className="m-0 grid grid-cols-[1fr_auto] gap-y-1">
            <dt className="text-muted">Coins earned</dt>
            <dd className="m-0 text-right font-bold tabular-nums">{st.earned.toLocaleString("en-US")}</dd>
            <dt className="text-muted">Coins spent</dt>
            <dd className="m-0 text-right font-bold tabular-nums">{st.spent.toLocaleString("en-US")}</dd>
          </dl>
          {st.recent.length > 0 && (
            <ul className="m-0 flex list-none flex-col gap-1 border-t border-line p-0 pt-2 text-xs">
              {st.recent.map((r, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span>{r.item}</span>
                  <span className="text-muted">
                    −{r.cost.toLocaleString("en-US")} · {formatDateTime(r.at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/dashboard/rewards" prefetch={false}>
            See my free bets →
          </Link>
        </Card>
      </div>
    </>
  );
}
