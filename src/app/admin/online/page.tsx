import type { Metadata } from "next";
import Link from "next/link";
import { FaDesktop, FaGlobe, FaMobileScreen, FaUser, FaUsers } from "react-icons/fa6";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Card } from "@/components/ui/Card";
import { MetricCard } from "@/components/ui/MetricCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/components/ui/cn";
import { requireAdmin } from "@/server/auth";
import { ONLINE_MS, onlineNow, type OnlineRow } from "@/server/traffic";

export const metadata: Metadata = { title: "Online now" };
export const dynamic = "force-dynamic";

const FILTERS = [
  ["all", "Everyone"],
  ["web", "Website"],
  ["app", "Mobile app"],
  ["members", "Signed-in members"],
] as const;
type Filter = (typeof FILTERS)[number][0];
const DEVICE: Record<string, string> = { android: "Android", ios: "iPhone / iPad", mobile: "Phone", desktop: "Computer" };

/** "20s ago", "2 min ago". */
function ago(iso: string, now: number) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  return s < 60 ? `${s}s ago` : `${Math.floor(s / 60)} min ago`;
}

export default async function OnlineNowPage({ searchParams }: PageProps<"/admin/online">) {
  await requireAdmin("users.read");
  const { show } = await searchParams;
  const filter: Filter = FILTERS.some(([k]) => k === show) ? (show as Filter) : "all";
  const { at: now, rows: all } = await onlineNow().catch(() => ({ at: 0, rows: [] as OnlineRow[] }));
  const app = all.filter((r) => r.app), web = all.filter((r) => !r.app), members = all.filter((r) => r.userId);
  const rows = filter === "web" ? web : filter === "app" ? app : filter === "members" ? members : all;

  return (
    <>
      <AutoRefresh every={20_000} />
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Online now</h1>
        <p className="m-0 text-sm text-body">
          Everyone with the site or the app open in the last {ONLINE_MS / 60_000} minutes. Refreshes every 20 seconds. Admins aren&apos;t counted.
        </p>
      </div>

      <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-4">
        <MetricCard label="Online now" icon={<FaUsers className="text-success" aria-hidden />} value={String(all.length)} note={`${members.length} signed in · ${all.length - members.length} guests`} />
        <MetricCard label="On the website" icon={<FaGlobe className="text-blue dark:text-series-actual" aria-hidden />} value={String(web.length)} note={`${web.filter((r) => r.userId).length} signed in`} />
        <MetricCard label="On the mobile app" icon={<FaMobileScreen className="text-orange" aria-hidden />} value={String(app.length)} note={`${app.filter((r) => r.userId).length} signed in`} />
      </section>

      <nav aria-label="Show" className="flex flex-wrap gap-2">
        {FILTERS.map(([k, label]) => (
          <Link
            key={k}
            href={k === "all" ? "/admin/online" : `/admin/online?show=${k}`}
            aria-current={k === filter ? "page" : undefined}
            className={cn(
              "inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-semibold no-underline",
              k === filter ? "border-orange bg-orange-tint text-ink" : "border-line bg-card text-muted hover:text-ink",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>

      <Card className="overflow-hidden p-0">
        {rows.length === 0 ? (
          <p className="m-0 p-5 text-sm text-muted">Nobody here right now.</p>
        ) : (
          <ul className="m-0 list-none divide-y divide-line p-0">
            {rows.map((r) => (
              <li key={r.visitor} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 text-sm">
                <span className="flex min-w-[200px] flex-1 items-center gap-2.5">
                  <FaUser aria-hidden className={r.userId ? "text-success" : "text-muted"} />
                  {r.userId ? (
                    <Link href={`/admin/users/${r.userId}`} className="flex min-w-0 flex-col font-semibold text-ink no-underline hover:text-orange">
                      <span className="truncate">{r.name ?? "Member"}</span>
                      <span className="truncate text-xs font-normal text-muted">{r.email}</span>
                    </Link>
                  ) : (
                    <span className="text-muted">Guest (not signed in)</span>
                  )}
                </span>
                <StatusBadge tone={r.app ? "warning" : "info"}>
                  {r.app ? <FaMobileScreen aria-hidden /> : <FaDesktop aria-hidden />} {r.app ? "App" : "Website"}
                </StatusBadge>
                <span className="w-28 text-xs text-muted">{DEVICE[r.device] ?? r.device}</span>
                <span className="w-44 truncate font-mono text-xs text-body" title={r.path}>{r.path}</span>
                <span className="w-36 truncate text-xs text-muted">{[r.city, r.country].filter(Boolean).join(", ") || "Unknown place"}</span>
                <span className="w-20 text-right text-xs tabular-nums text-muted">{ago(r.lastSeen, now)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="m-0 text-xs text-muted">
        &quot;App&quot; means the site opened as the installed app (the Android app or added to the home screen). Location comes from the network, roughly to the city; no IP addresses are stored.
      </p>
    </>
  );
}
