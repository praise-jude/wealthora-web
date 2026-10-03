import type { Metadata } from "next";
import { Card } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import { formatDateTime, formatSigned } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { listAll, Q } from "@/server/appwrite";

export const metadata: Metadata = { title: "Transactions" };

const statusColor: Record<string, string> = {
  completed: "text-success",
  pending: "text-warning",
  processing: "text-blue dark:text-series-actual",
  failed: "text-danger",
};

export default async function TransactionsPage() {
  const user = await requireUser();
  const rows = (await listAll<{ wallet: string; amount: number; status: string; ref: string; description: string; created_at: string }>("ledger_entries", [Q.equal("user_id", user.id)]))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 200);

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Transactions</h1>
      <Card className="p-[22px]">
        {rows.length === 0 ? (
          <p className="m-0 text-sm text-muted">No transactions yet.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {rows.map((t) => (
              <li key={t.$id} className="flex items-center gap-3 border-t border-line-soft py-2.5 first:border-t-0">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">{t.description}</span>
                  <span className="text-xs text-muted">
                    <span className="font-mono">{t.ref}</span> · {t.wallet === "reward" ? "Reward wallet" : "Funding wallet"} · {formatDateTime(t.created_at)}
                  </span>
                </div>
                <div className="flex flex-col items-end gap-0.5">
                  <span className={cn("text-sm font-bold", t.amount > 0 ? "text-success" : "text-ink")}>{formatSigned(t.amount / 100)}</span>
                  <span className={cn("text-[11px] font-semibold capitalize", statusColor[t.status])}>{t.status}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
