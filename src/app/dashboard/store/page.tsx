import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StoreFront } from "@/components/dashboard/StoreFront";
import { requireUser } from "@/server/auth";
import { gameOff } from "@/server/gamecontrols";
import { myOrders, products } from "@/server/store";

export const metadata: Metadata = { title: "Store" };
export const dynamic = "force-dynamic";

export default async function StorePage() {
  const user = await requireUser();
  if (await gameOff("store")) redirect("/dashboard");
  const [list, orders] = await Promise.all([products(), myOrders(user.id)]);
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Wealthora Store</h1>
        <p className="m-0 max-w-2xl text-sm text-body">Jerseys, caps and more, paid from your wallet and delivered to your door. We tell you when your order ships.</p>
      </div>
      <StoreFront products={list} orders={orders} phone={user.phone ?? ""} />
    </>
  );
}
