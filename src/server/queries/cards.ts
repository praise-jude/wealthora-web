import "server-only";
import { formatDateTime } from "@/lib/format";
import { getMany, list, Q } from "../appwrite";

const K = 100;

export type CardPaymentView = { id: string; reference: string; amount: number; status: string; channel: string | null; provider: string; createdAt: string; user?: string };

type Row = { user_id: string; reference: string; amount: number; status: string; channel: string | null; provider?: string | null; created_at: string };

const view = (r: Row & { $id: string }): CardPaymentView => ({
  id: r.$id,
  reference: r.reference,
  amount: r.amount / K,
  status: r.status,
  channel: r.channel,
  provider: r.provider ?? "paystack",
  createdAt: formatDateTime(r.created_at),
});

export async function listMyCardPayments(userId: string): Promise<CardPaymentView[]> {
  const { rows } = await list<Row>("card_payments", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(15)]);
  return rows.map(view);
}

export async function listCardPayments(limit = 40): Promise<CardPaymentView[]> {
  const { rows } = await list<Row>("card_payments", [Q.desc("created_at"), Q.limit(limit)]);
  const users = await getMany<{ name: string }>("users", rows.map((r) => r.user_id));
  return rows.map((r) => ({ ...view(r), user: users.get(r.user_id)?.name ?? "Unknown user" }));
}
