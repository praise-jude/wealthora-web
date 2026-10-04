import "server-only";
import { formatDateTime } from "@/lib/format";
import { getMany, list, listAll, Q } from "../appwrite";

const K = 100;

type L = { seller_id: string; investment_id: string; property_id: string; units: number; initial_units: number; unit_price: number; status: string; cancel_reason: string | null; created_at: string };
type Inv = { user_id: string; units: number; amount: number; current_value: number; status: string; created_at: string };
type P = { name: string; location: string; image_url: string | null; slug: string };

/** "Adaeze Okafor" -> "Adaeze O." so members never see each other's full names. */
const shortName = (n: string) => {
  const p = n.trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1]![0]}.` : (p[0] ?? "A member");
};

export type ListingView = {
  id: string;
  propertyName: string;
  location: string;
  imageUrl?: string;
  units: number;
  initialUnits: number;
  /** naira */
  unitPrice: number;
  unitValue: number;
  vsValuePct: number;
  seller: string;
  sellerEmail?: string;
  mine: boolean;
  status: string;
  cancelReason: string;
  created: string;
};

async function decorate(rows: ({ $id: string } & L)[], viewerId: string, withEmail = false): Promise<ListingView[]> {
  const [props, invs, users] = await Promise.all([
    getMany<P>("properties", rows.map((r) => r.property_id)),
    getMany<Inv>("investments", rows.map((r) => r.investment_id)),
    getMany<{ name: string; email: string }>("users", rows.map((r) => r.seller_id)),
  ]);
  return rows.map((r) => {
    const p = props.get(r.property_id);
    const inv = invs.get(r.investment_id);
    const unitValue = inv && inv.units > 0 ? inv.current_value / inv.units / K : 0;
    const unitPrice = r.unit_price / K;
    return {
      id: r.$id,
      propertyName: p?.name ?? "Property",
      location: p?.location ?? "",
      imageUrl: p?.image_url ?? undefined,
      units: r.units,
      initialUnits: r.initial_units,
      unitPrice,
      unitValue,
      vsValuePct: unitValue ? (unitPrice / unitValue - 1) * 100 : 0,
      seller: shortName(users.get(r.seller_id)?.name ?? "A member"),
      sellerEmail: withEmail ? users.get(r.seller_id)?.email : undefined,
      mine: r.seller_id === viewerId,
      status: r.status,
      cancelReason: r.cancel_reason ?? "",
      created: formatDateTime(r.created_at),
    };
  });
}

/** Everything other members are offering right now (newest first). */
export async function openListings(viewerId: string): Promise<ListingView[]> {
  const { rows } = await list<L>("listings", [Q.equal("status", "open"), Q.desc("created_at"), Q.limit(100)]);
  return decorate(rows, viewerId);
}

export async function myListings(userId: string): Promise<ListingView[]> {
  const { rows } = await list<L>("listings", [Q.equal("seller_id", userId), Q.desc("created_at"), Q.limit(30)]);
  return decorate(rows, userId);
}

export type TradeView = { id: string; ref: string; side: "bought" | "sold"; propertyName: string; units: number; unitPrice: number; gross: number; fee: number; when: string };

export async function myTrades(userId: string): Promise<TradeView[]> {
  const { rows } = await list<{ buyer_id: string; seller_id: string; property_id: string; units: number; unit_price: number; gross: number; fee: number; ref: string; created_at: string }>("market_trades", [
    Q.or([Q.equal("buyer_id", userId), Q.equal("seller_id", userId)]),
    Q.desc("created_at"),
    Q.limit(20),
  ]);
  const props = await getMany<P>("properties", rows.map((r) => r.property_id));
  return rows.map((r) => ({
    id: r.$id, ref: r.ref, side: r.buyer_id === userId ? "bought" : "sold", propertyName: props.get(r.property_id)?.name ?? "Property",
    units: r.units, unitPrice: r.unit_price / K, gross: r.gross / K, fee: r.fee / K, when: formatDateTime(r.created_at),
  }));
}

export type Sellable = { id: string; propertyName: string; location: string; units: number; free: number; unitValue: number };

/** One holding the member could sell from, with how many units are still free (not already on offer). */
export async function sellable(userId: string, investmentId: string): Promise<Sellable | null> {
  const inv = (await getMany<Inv & { property_id: string }>("investments", [investmentId])).get(investmentId);
  if (!inv || inv.user_id !== userId || inv.status !== "active" || inv.units < 1) return null;
  const [open, props] = await Promise.all([
    listAll<{ units: number }>("listings", [Q.equal("investment_id", investmentId), Q.equal("status", "open"), Q.select(["units"])]),
    getMany<P>("properties", [inv.property_id]),
  ]);
  const p = props.get(inv.property_id);
  return { id: investmentId, propertyName: p?.name ?? "Property", location: p?.location ?? "", units: inv.units, free: inv.units - open.reduce((s, l) => s + l.units, 0), unitValue: inv.current_value / inv.units / K };
}

export type AdminTrade = { id: string; ref: string; propertyName: string; buyer: string; seller: string; units: number; gross: number; fee: number; when: string };

export async function adminMarket() {
  const [open, trades] = await Promise.all([
    list<L>("listings", [Q.equal("status", "open"), Q.desc("created_at"), Q.limit(100)]),
    list<{ buyer_id: string; seller_id: string; property_id: string; units: number; gross: number; fee: number; ref: string; created_at: string }>("market_trades", [Q.desc("created_at"), Q.limit(50)]),
  ]);
  const [listings, props, users] = await Promise.all([
    decorate(open.rows, "", true),
    getMany<P>("properties", trades.rows.map((t) => t.property_id)),
    getMany<{ name: string; email: string }>("users", trades.rows.flatMap((t) => [t.buyer_id, t.seller_id])),
  ]);
  const tradeViews: AdminTrade[] = trades.rows.map((t) => ({
    id: t.$id, ref: t.ref, propertyName: props.get(t.property_id)?.name ?? "Property", buyer: users.get(t.buyer_id)?.email ?? "?", seller: users.get(t.seller_id)?.email ?? "?",
    units: t.units, gross: t.gross / K, fee: t.fee / K, when: formatDateTime(t.created_at),
  }));
  return { listings, trades: tradeViews, feesTotal: tradeViews.reduce((s, t) => s + t.fee, 0), volume: tradeViews.reduce((s, t) => s + t.gross, 0) };
}
