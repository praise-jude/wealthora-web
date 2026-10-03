import "server-only";
import { getMany, listAll, Q } from "../appwrite";

const K = 100;
export type HoldingRow = { id: string; member: string; email: string; property: string; units: number; paid: number; value: number; status: string; date: string };
export type PropertyTotals = { id: string; name: string; holders: number; paid: number; value: number };

export async function investmentsOverview(filter: "active" | "closed" | "all") {
  const all = await listAll<{ user_id: string; property_id: string; units: number; amount: number; current_value: number; status: string; created_at: string }>("investments", [Q.select(["user_id", "property_id", "units", "amount", "current_value", "status", "created_at"])]);
  const open = all.filter((r) => r.status === "active");
  const shown = (filter === "all" ? all : filter === "active" ? open : all.filter((r) => r.status !== "active")).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 100);

  const [users, props] = await Promise.all([
    getMany<{ name: string; email: string }>("users", shown.map((r) => r.user_id)),
    getMany<{ name: string }>("properties", all.map((r) => r.property_id)),
  ]);

  const byProp = new Map<string, PropertyTotals>();
  for (const r of open) {
    const t = byProp.get(r.property_id) ?? { id: r.property_id, name: props.get(r.property_id)?.name ?? "Property", holders: 0, paid: 0, value: 0 };
    t.holders += 1;
    t.paid += r.amount / K;
    t.value += r.current_value / K;
    byProp.set(r.property_id, t);
  }

  return {
    totals: {
      holdings: open.length,
      investors: new Set(open.map((r) => r.user_id)).size,
      paid: open.reduce((s, r) => s + r.amount, 0) / K,
      value: open.reduce((s, r) => s + r.current_value, 0) / K,
    },
    byProperty: [...byProp.values()].sort((a, b) => b.value - a.value),
    rows: shown.map<HoldingRow>((r) => ({
      id: (r as unknown as { $id: string }).$id,
      member: users.get(r.user_id)?.name ?? "Unknown",
      email: users.get(r.user_id)?.email ?? "",
      property: props.get(r.property_id)?.name ?? "Property",
      units: r.units,
      paid: r.amount / K,
      value: r.current_value / K,
      status: r.status,
      date: r.created_at.slice(0, 10),
    })),
  };
}

