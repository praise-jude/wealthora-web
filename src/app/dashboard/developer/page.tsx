import type { Metadata } from "next";
import Link from "next/link";
import { ApiSamples } from "@/components/ApiSamples";
import { DeveloperPanel } from "@/components/dashboard/DeveloperPanel";
import { API_PRODUCTS } from "@/lib/api";
import { requireUser } from "@/server/auth";
import { apiAccount, myKeys, onSaleProducts } from "@/server/apiplatform";
import { getSettings } from "@/server/settings";
import { TgBotPanel } from "@/components/dashboard/TgBotPanel";
import { myChannels } from "@/server/tgbot";

export const metadata: Metadata = { title: "Developer API" };
export const dynamic = "force-dynamic";

export default async function DeveloperPage() {
  const user = await requireUser();
  const [keys, account, cfg] = await Promise.all([myKeys(user.id), apiAccount(user.id), getSettings()]);
  const onSale = [...(await onSaleProducts(cfg.apiSales))];
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Developer API</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Plug Wealthora into your own site, app or bot: AI tips and predictions, football analytics, AI chat, NUBAN checks, receipts, betting pictures, Nigeria data, SMS, and airtime and bills for your customers. Read the{" "}
          <Link href="/developers">API docs and widget guide</Link>.
        </p>
      </div>
      <ApiSamples />
      <DeveloperPanel keys={keys} account={account} products={API_PRODUCTS} onSale={onSale} smsPrice={cfg.apiSmsPrice} />
      <TgBotPanel active={Boolean(account.subs.tgbot?.active)} channels={await myChannels(user.id).catch(() => [])} botName={process.env.TELEGRAM_BOT_USERNAME || "WEALTHORABOT"} />
    </>
  );
}
