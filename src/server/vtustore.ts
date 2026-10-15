import "server-only";
import { get, listAll, newId, nowIso, op, Q, tableName, transact, update, withLock } from "./appwrite";
import { apiAccount } from "./apiplatform";
import { billServices, payBill, variations } from "./bills";
import { sql } from "./sql";
import { lookupNetwork, NETWORK_SERVICE } from "@/lib/networks";

/**
 * VTU Store (white-label, the "vtustore" API product): an approved reseller gets a branded page at /s/<slug> where their own
 * customers order airtime and data at the reseller's prices. The customer pays the reseller directly (bank transfer details on the
 * page, proof by WhatsApp), so no money passes through us for the sale; the reseller then presses "Paid → deliver" and the
 * airtime or data is bought from the reseller's Wealthora wallet at the reseller price (payBill, with their discount and limits).
 * Pending orders expire after 24 hours. Public ordering is rate-limited per customer number and per IP.
 */
type StoreRow = { user_id: string; brand: string; whatsapp: string; bank_name: string; bank_account: string; account_name: string; markup_pct: number; status: string; created_at: string };
type OrderRow = { store_id: string; owner_id: string; kind: string; service: string; target: string; variation: string | null; label: string; amount: number; price: number; status: string; bill_ref: string | null; note: string | null; ip: string | null; created_at: string; updated_at: string };
export type StoreView = { slug: string; brand: string; whatsapp: string; bankName: string; bankAccount: string; accountName: string; markupPct: number; status: string; ownerId: string };
export type StoreOrder = { id: string; kind: string; service: string; target: string; label: string; amount: number; price: number; status: string; note: string | null; createdAt: string };

const sv = (slug: string, r: StoreRow): StoreView => ({ slug, brand: r.brand, whatsapp: r.whatsapp, bankName: r.bank_name, bankAccount: r.bank_account, accountName: r.account_name, markupPct: r.markup_pct, status: r.status, ownerId: r.user_id });
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const DAY = 86_400_000;

/** Is the store open: active, owner approved for Bills and with an active VTU Store plan. */
async function ownerOk(userId: string): Promise<boolean> {
  const a = await apiAccount(userId).catch(() => null);
  return Boolean(a?.bills && a.subs.vtustore?.active);
}

export async function storeBySlug(slug: string): Promise<(StoreView & { open: boolean }) | null> {
  if (!/^[a-z0-9-]{3,30}$/.test(slug)) return null;
  const r = await get<StoreRow>("vtu_stores", slug).catch(() => null);
  if (!r) return null;
  return { ...sv(slug, r), open: r.status === "active" && (await ownerOk(r.user_id)) };
}
export async function myStore(userId: string): Promise<StoreView | null> {
  const r = (await listAll<StoreRow>("vtu_stores", [Q.equal("user_id", userId), Q.limit(1)]))[0];
  return r ? sv(r.$id, r) : null;
}

/** Create or update the owner's store. */
export async function saveStore(userId: string, input: { slug: string; brand: string; whatsapp: string; bankName: string; bankAccount: string; accountName: string; markupPct: number }): Promise<{ ok: true; slug: string } | { ok: false; error: string }> {
  if (!(await ownerOk(userId))) return { ok: false, error: "You need reseller (Bills) approval and an active VTU Store plan (Dashboard → Developer API)." };
  const slug = input.slug.trim().toLowerCase();
  if (!/^[a-z0-9-]{3,30}$/.test(slug) || ["admin", "api", "www", "wealthora", "wealthorabet", "support"].includes(slug)) return { ok: false, error: "Choose a store address of 3–30 letters, numbers or dashes, e.g. ada-vtu." };
  const brand = input.brand.trim().replace(/\s+/g, " ").slice(0, 60);
  const wa = input.whatsapp.replace(/[^\d]/g, "").slice(0, 15);
  const acct = input.bankAccount.replace(/[^\d]/g, "");
  if (brand.length < 2) return { ok: false, error: "Give the store a name." };
  if (wa.length < 10) return { ok: false, error: "Give your WhatsApp number (customers send payment proof there)." };
  if (!/^\d{10}$/.test(acct) || input.bankName.trim().length < 2 || input.accountName.trim().length < 3) return { ok: false, error: "Give the bank, 10-digit account number and account name customers pay into." };
  const markup = Math.round(Number(input.markupPct));
  if (!(markup >= 0 && markup <= 20)) return { ok: false, error: "Set your markup between 0% and 20%." };
  const existing = await myStore(userId);
  const taken = await get<StoreRow>("vtu_stores", slug).catch(() => null);
  if (taken && taken.user_id !== userId) return { ok: false, error: "That store address is taken. Pick another." };
  const row = { brand, whatsapp: wa, bank_name: input.bankName.trim().slice(0, 60), bank_account: acct, account_name: input.accountName.trim().slice(0, 80), markup_pct: markup, status: "active" };
  if (existing && existing.slug !== slug) return { ok: false, error: `Your store address is ${existing.slug}; it can't be changed.` };
  if (existing) await update("vtu_stores", slug, row);
  else await transact([op.create("vtu_stores", slug, { user_id: userId, ...row, created_at: nowIso() })]);
  return { ok: true, slug };
}

/** What the store page offers: networks, and data bundles per network (from the bills provider), at the store's prices. */
export async function storeCatalogue(markupPct: number) {
  const svc = billServices();
  const nets = Object.entries(NETWORK_SERVICE).filter(([, s]) => svc.airtime.some((a) => a.id === s.airtime));
  const data: Record<string, { code: string; name: string; price: number }[]> = {};
  for (const [net, s] of nets) {
    const v = await variations(s.data).catch(() => []);
    data[net] = v.slice(0, 40).map((x) => ({ code: x.code, name: x.name, price: Math.ceil((x.amount * (100 + markupPct)) / 100) }));
  }
  return { networks: nets.map(([n]) => n), data };
}

/** A customer places an order on the public store page (nothing is charged yet: they pay the reseller). */
export async function placeStoreOrder(slug: string, input: { kind: string; phone: string; amountNaira?: number; variation?: string }, ip: string | null): Promise<{ ok: true; id: string; price: number; label: string } | { ok: false; error: string }> {
  const store = await storeBySlug(slug);
  if (!store?.open) return { ok: false, error: "This store isn't taking orders right now." };
  const l = lookupNetwork(input.phone);
  if (!l.valid || !l.network) return { ok: false, error: "Enter an 11-digit Nigerian phone number, e.g. 08031234567." };
  const s = NETWORK_SERVICE[l.network];
  let amount: number, label: string, variation: string | null = null, service: string;
  if (input.kind === "airtime") {
    amount = Math.round(Number(input.amountNaira) * 100);
    if (!(amount >= 50_00 && amount <= 20_000_00)) return { ok: false, error: "Airtime from ₦50 to ₦20,000." };
    service = s.airtime;
    label = `${l.network} airtime ${naira(amount)}`;
  } else if (input.kind === "data") {
    const v = (await variations(s.data)).find((x) => x.code === input.variation);
    if (!v) return { ok: false, error: "Pick a data bundle." };
    amount = v.amount;
    variation = v.code;
    service = s.data;
    label = `${l.network} ${v.name}`.slice(0, 120);
  } else return { ok: false, error: "Pick airtime or data." };
  const price = Math.ceil((amount * (100 + store.markupPct)) / 100);
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const recent = await sql<{ byphone: number; byip: number }>(
    `SELECT COUNT(*) FILTER (WHERE target = $2 AND status = 'pending')::int AS byphone, COUNT(*) FILTER (WHERE ip = $3)::int AS byip FROM ${tableName("vtu_orders")} WHERE store_id = $1 AND created_at > $4`,
    [slug, l.local, ip ?? "", since],
  );
  if (Number(recent.rows[0]?.byphone ?? 0) >= 5) return { ok: false, error: "This number already has 5 orders waiting. Pay for those first." };
  if (ip && Number(recent.rows[0]?.byip ?? 0) >= 20) return { ok: false, error: "Too many orders from here. Try again later." };
  const id = newId(), at = nowIso();
  await transact([
    op.create("vtu_orders", id, { store_id: slug, owner_id: store.ownerId, kind: input.kind, service, target: l.local!, variation, label, amount, price, status: "pending", bill_ref: null, note: null, ip, created_at: at, updated_at: at }),
    op.create("notifications", newId(), { user_id: store.ownerId, title: "New store order", body: `${label} for ${l.local}: ${naira(price)}. Deliver it from Dashboard → Reseller once the customer has paid.`, read_at: null, created_at: at }),
  ]);
  return { ok: true, id, price, label };
}

export async function storeOrders(userId: string): Promise<StoreOrder[]> {
  const rows = await listAll<OrderRow>("vtu_orders", [Q.equal("owner_id", userId), Q.desc("created_at"), Q.limit(100)]);
  const now = Date.now();
  return rows.map((r) => ({ id: r.$id, kind: r.kind, service: r.service, target: r.target, label: r.label, amount: r.amount, price: r.price, status: r.status === "pending" && now - Date.parse(r.created_at) > DAY ? "expired" : r.status, note: r.note, createdAt: r.created_at }));
}

/** Owner: the customer has paid, deliver it from the reseller wallet (at reseller price), or cancel. */
export async function settleStoreOrder(userId: string, id: string, action: "deliver" | "cancel", discountPct: number): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  return withLock(`vtuorder:${id}`, async () => {
    const o = await get<OrderRow>("vtu_orders", id).catch(() => null);
    if (!o || o.owner_id !== userId) return { ok: false as const, error: "Unknown order." };
    if (o.status !== "pending") return { ok: false as const, error: `This order is already ${o.status}.` };
    if (action === "cancel") {
      await update("vtu_orders", id, { status: "cancelled", updated_at: nowIso() });
      return { ok: true as const, message: "Order cancelled." };
    }
    if (Date.now() - Date.parse(o.created_at) > DAY) {
      await update("vtu_orders", id, { status: "expired", updated_at: nowIso() });
      return { ok: false as const, error: "This order is over 24 hours old and has expired. Ask the customer to order again." };
    }
    const a = await apiAccount(userId);
    const r = await payBill(userId, { service: o.service, target: o.target, amount: o.amount, variation: o.variation }, 0, { max: a.billsMax, daily: a.billsDaily, discountPct });
    if (!r.ok) return { ok: false as const, error: r.error };
    await update("vtu_orders", id, { status: r.status === "delivered" ? "delivered" : "processing", bill_ref: r.ref ?? null, note: r.message.slice(0, 200), updated_at: nowIso() });
    return { ok: true as const, message: r.status === "delivered" ? `Delivered: ${o.label} to ${o.target}.` : "Sent: the network is still processing it (it finishes or refunds by itself)." };
  });
}
