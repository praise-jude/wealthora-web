import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDateTime, formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { myGroups } from "@/server/groups";

export const metadata: Metadata = { title: "Group tickets" };
export const dynamic = "force-dynamic";
const money = (k: number) => formatMoney(k / 100, "NGN", 2);
const LABEL: Record<string, string> = { open: "Collecting", placed: "Placed", won: "Won", lost: "Lost", refunded: "Refunded", cancelled: "Cancelled" };

async function go(form: FormData) {
  "use server";
  const code = String(form.get("code") ?? "").trim().toUpperCase();
  redirect(/^[A-Z2-9]{6}$/.test(code) ? `/dashboard/group/${code}` : "/dashboard/group?bad=1");
}

export default async function GroupsPage({ searchParams }: PageProps<"/dashboard/group">) {
  const user = await requireUser();
  const sp = await searchParams;
  const groups = await myGroups(user.id, 20);
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Group tickets</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Bet together: one slip, everyone chips in, and the winnings are shared automatically by what each person paid. To start one, build your slip on the{" "}
          <Link href="/dashboard/sports" prefetch={false}>
            Sports page
          </Link>{" "}
          and press <strong>Bet with friends</strong>.
        </p>
      </div>
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>Join with a code</CardTitle>
        <form action={go} className="flex gap-2">
          <input name="code" maxLength={6} required placeholder="e.g. K7M2QX" aria-label="Group ticket code" className="h-11 w-40 rounded-lg border border-line bg-field px-3 font-mono uppercase tracking-widest text-ink focus:border-orange focus:outline-none" />
          <button type="submit" className="h-11 rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue">
            Open
          </button>
        </form>
        {sp.bad && <p className="m-0 text-sm text-danger">Enter the 6-character code your friend shared.</p>}
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>My group tickets</CardTitle>
        {groups.length === 0 ? (
          <p className="m-0 text-sm text-muted">You haven&apos;t joined a group ticket yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {groups.map((g) => (
              <li key={g.code}>
                <Link href={`/dashboard/group/${g.code}`} prefetch={false} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-field p-3 text-sm text-ink no-underline hover:ring-1 hover:ring-orange">
                  <span className="flex flex-col">
                    <span className="font-semibold">
                      {g.title} <span className="font-mono text-xs text-muted">{g.code}</span>
                    </span>
                    <span className="text-xs text-muted">
                      My share {money(g.myShare)} · pool {money(g.pool)} of {money(g.target)} · {formatDateTime(g.createdAt)}
                    </span>
                  </span>
                  <StatusBadge tone={g.status === "won" ? "success" : g.status === "lost" ? "danger" : g.status === "open" || g.status === "placed" ? "info" : "neutral"}>{LABEL[g.status] ?? g.status}</StatusBadge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
