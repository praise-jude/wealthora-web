import type { Metadata } from "next";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { search } from "@/server/queries/admin";

export const metadata: Metadata = { title: "Search" };

export default async function AdminSearchPage({ searchParams }: PageProps<"/admin/search">) {
  await requireAdmin("users.read");
  const { q } = await searchParams;
  const query = (typeof q === "string" ? q : "").trim().slice(0, 100);

  if (query.length < 2) return <p className="m-0 text-sm text-muted">Type at least 2 characters in the search bar.</p>;
  const r = await search(query);
  const total = r.users.length + r.transactions.length + r.withdrawals.length;

  return (
    <>
      <p className="m-0 text-sm text-muted">
        {total} result{total === 1 ? "" : "s"} for “{query}”
      </p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] gap-4">
        <Card className="flex flex-col gap-2 p-5">
          <CardTitle>Users</CardTitle>
          {r.users.length === 0 && <p className="m-0 text-sm text-muted">No matches.</p>}
          {r.users.map((u) => (
            <div key={u.id} className="flex flex-col border-t border-line-soft py-2 text-[13px]">
              <span className="font-semibold">
                {u.name} <span className="font-mono text-xs font-normal text-muted">USR-{u.seq}</span>
              </span>
              <span className="text-xs text-muted">{u.email}</span>
            </div>
          ))}
        </Card>
        <Card className="flex flex-col gap-2 p-5">
          <CardTitle>Transactions</CardTitle>
          {r.transactions.length === 0 && <p className="m-0 text-sm text-muted">No matches.</p>}
          {r.transactions.map((t) => (
            <div key={t.id} className="flex flex-col border-t border-line-soft py-2 text-[13px]">
              <span className="font-semibold">
                <span className="font-mono">{t.ref}</span> · {t.amount}
              </span>
              <span className="text-xs text-muted">
                {t.name} · {t.description} · {t.status}
              </span>
            </div>
          ))}
        </Card>
        <Card className="flex flex-col gap-2 p-5">
          <CardTitle>Withdrawals</CardTitle>
          {r.withdrawals.length === 0 && <p className="m-0 text-sm text-muted">No matches.</p>}
          {r.withdrawals.map((w) => (
            <div key={w.id} className="flex flex-col border-t border-line-soft py-2 text-[13px]">
              <span className="font-semibold">
                <span className="font-mono">{w.ref}</span> · {w.amount}
              </span>
              <span className="text-xs text-muted">
                {w.name} · {w.status.replaceAll("_", " ")}
              </span>
            </div>
          ))}
        </Card>
      </div>
    </>
  );
}
