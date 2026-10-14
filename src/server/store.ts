import "server-only";
import { get, listAll, newId, nowIso, op, Q, transact, update, withLock } from "./appwrite";
import { realBalance } from "./betting";

/**
 * Wealthora Store: merchandise (jerseys, caps…) the site sells. Admins add products with price and stock; members order from
 * their Funding wallet with a delivery address and phone. Stock is taken under a lock per product, so it never goes below
 * zero. Admins move an order to shipped / delivered (the member is told each time) or cancel it, which refunds it once and
 * puts the stock back.
 */
type ProductRow = { name: string; description: string | null; price: number; stock: number; image: string | null; active: boolean; created_at: string };
type OrderRow = { user_id: string; product_id: string; name: string; qty: number; total: number; address: string; phone: string; status: string; note: string | null; created_at: string; updated_at: string };
export type Product = { id: string; name: string; description: string | null; price: number; stock: number; image: string | null; active: boolean };
export type Order = { id: string; userId: string; productId: string; name: string; qty: number; total: number; address: string; phone: string; status: string; note: string | null; createdAt: string };

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const pv = (r: ProductRow & { $id: string }): Product => ({ id: r.$id, name: r.name, description: r.description, price: r.price, stock: r.stock, image: r.image, active: r.active });
const ov = (r: OrderRow & { $id: string }): Order => ({ id: r.$id, userId: r.user_id, productId: r.product_id, name: r.name, qty: r.qty, total: r.total, address: r.address, phone: r.phone, status: r.status, note: r.note, createdAt: r.created_at });

export async function products(all = false): Promise<Product[]> {
  return (await listAll<ProductRow>("products", [...(all ? [] : [Q.equal("active", true)]), Q.desc("created_at"), Q.limit(200)])).map(pv);
}

export async function saveProduct(input: { id?: string; name: string; description: string; price: number; stock: number; image: string; active: boolean }): Promise<{ ok: true } | { ok: false; error: string }> {
  const name = input.name.trim().slice(0, 100);
  if (name.length < 2) return { ok: false, error: "Give the product a name." };
  const price = Math.round(input.price * 100), stock = Math.round(input.stock);
  if (!(price >= 100 && price <= 10_000_000_00)) return { ok: false, error: "Set a price of ₦1 or more." };
  if (!(stock >= 0 && stock <= 1_000_000)) return { ok: false, error: "Set how many are in stock." };
  const image = input.image.trim();
  if (image && !/^(\/media\/[A-Za-z0-9]+|https:\/\/[^\s]{4,300})$/.test(image)) return { ok: false, error: "The picture must be an uploaded photo (/media/…) or an https link." };
  const row = { name, description: input.description.trim().slice(0, 1000) || null, price, stock, image: image || null, active: input.active };
  if (input.id && (await get("products", input.id).catch(() => null))) await update("products", input.id, row);
  else await transact([op.create("products", newId(), { ...row, created_at: nowIso() })]);
  return { ok: true };
}

/** Order 1–10 of a product, delivered to the address given. */
export async function placeOrder(userId: string, productId: string, qty: number, address: string, phone: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const n = Math.round(qty);
  if (!(n >= 1 && n <= 10)) return { ok: false, error: "Order 1 to 10 at a time." };
  const addr = address.trim().replace(/\s+/g, " ").slice(0, 300), tel = phone.replace(/[^\d+]/g, "").slice(0, 20);
  if (addr.length < 10) return { ok: false, error: "Give the full delivery address (street, area, city, state)." };
  if (tel.length < 10) return { ok: false, error: "Give a phone number for the delivery." };
  return withLock(`product:${productId}`, async () => {
    const p = await get<ProductRow>("products", productId).catch(() => null);
    if (!p || !p.active) return { ok: false as const, error: "This product isn't on sale." };
    if (p.stock < n) return { ok: false as const, error: p.stock ? `Only ${p.stock} left.` : "Sold out." };
    const total = p.price * n;
    return withLock(`funding:${userId}`, async () => {
      const balance = await realBalance(userId);
      if (balance < total) return { ok: false as const, error: `${n} × ${p.name} costs ${naira(total)}; your wallet has ${naira(balance)}.` };
      const id = newId(), at = nowIso();
      await transact([
        op.update("products", productId, { stock: p.stock - n }),
        op.create("orders", id, { user_id: userId, product_id: productId, name: p.name, qty: n, total, address: addr, phone: tel, status: "pending", note: null, created_at: at, updated_at: at }),
        op.create("ledger_entries", `so${id}`, { user_id: userId, wallet: "funding", amount: -total, kind: "store_order", status: "completed", ref: `ORD-${id.slice(0, 10).toUpperCase()}`, description: `Store: ${n} × ${p.name}`.slice(0, 290), provider: "store", created_at: at }),
      ]);
      return { ok: true as const, id };
    });
  });
}

export async function myOrders(userId: string): Promise<Order[]> {
  return (await listAll<OrderRow>("orders", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(50)])).map(ov);
}
export async function allOrders(status?: string): Promise<Order[]> {
  return (await listAll<OrderRow>("orders", [...(status ? [Q.equal("status", status)] : []), Q.desc("created_at"), Q.limit(300)])).map(ov);
}

/** Admin: move an order on, or cancel it (refund once and put the stock back). */
export async function setOrderStatus(id: string, status: "shipped" | "delivered" | "cancelled", note: string): Promise<{ ok: true } | { ok: false; error: string }> {
  return withLock(`order:${id}`, async () => {
    const o = await get<OrderRow>("orders", id).catch(() => null);
    if (!o) return { ok: false as const, error: "Unknown order." };
    if (o.status === "cancelled" || o.status === "delivered") return { ok: false as const, error: `This order is already ${o.status}.` };
    const at = nowIso();
    const msg = status === "shipped" ? `Your order (${o.qty} × ${o.name}) is on its way.` : status === "delivered" ? `Your order (${o.qty} × ${o.name}) was delivered. Enjoy!` : `Your order (${o.qty} × ${o.name}) was cancelled and ${naira(o.total)} is back in your wallet.`;
    const ops = [
      op.update("orders", id, { status, note: note.trim().slice(0, 200) || o.note, updated_at: at }),
      op.create("notifications", newId(), { user_id: o.user_id, title: `Order ${status}`, body: `${msg}${note.trim() ? ` ${note.trim().slice(0, 200)}` : ""}`, read_at: null, created_at: at }),
    ];
    if (status === "cancelled") {
      const p = await get<ProductRow>("products", o.product_id).catch(() => null);
      ops.push(op.create("ledger_entries", `sor${id}`, { user_id: o.user_id, wallet: "funding", amount: o.total, kind: "store_refund", status: "completed", ref: `ORD-${id.slice(0, 10).toUpperCase()}-R`, description: `Refund: store order ${o.qty} × ${o.name}`.slice(0, 290), provider: "store", created_at: at }));
      if (p) ops.push(op.update("products", o.product_id, { stock: p.stock + o.qty }));
    }
    await transact(ops);
    return { ok: true as const };
  });
}
