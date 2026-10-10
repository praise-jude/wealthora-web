import type { Metadata } from "next";
import Link from "next/link";
import { DeveloperPanel } from "@/components/dashboard/DeveloperPanel";
import { API_PLANS } from "@/lib/api";
import { requireUser } from "@/server/auth";
import { apiAccount, myKeys } from "@/server/apiplatform";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Developer API" };
export const dynamic = "force-dynamic";

export default async function DeveloperPage() {
  const user = await requireUser();
  const [keys, account, cfg] = await Promise.all([myKeys(user.id), apiAccount(user.id), getSettings()]);
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Developer API</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Put Wealthora&apos;s AI football tips and predictions in your own site, app or bot, or sell airtime and bills to your customers. Read the{" "}
          <Link href="/developers">API docs and widget guide</Link>.
        </p>
      </div>
      <DeveloperPanel keys={keys} account={account} plans={API_PLANS} salesOn={cfg.apiSales} />
    </>
  );
}
