import type { Metadata } from "next";
import { StoreAdmin } from "@/components/admin/StoreAdmin";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { allOrders, products } from "@/server/store";

export const metadata: Metadata = { title: "Store" };
export const dynamic = "force-dynamic";

export default async function AdminStorePage() {
  await requireAdmin("content.manage");
  const [list, orders] = await Promise.all([products(true), allOrders()]);
  return (
    <Card className="flex flex-col gap-3 p-5">
      <CardTitle>Wealthora Store</CardTitle>
      <p className="m-0 text-sm text-body">Add merchandise with price and stock. Members order from their wallet; ship and deliver here (they are told each time). Cancelling refunds the member and returns the stock.</p>
      <StoreAdmin products={list} orders={orders} />
    </Card>
  );
}
