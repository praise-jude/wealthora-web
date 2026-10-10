import { FaAndroid, FaApple, FaDesktop, FaDownload, FaUsers } from "react-icons/fa6";
import { Card, CardTitle } from "@/components/ui/Card";
import type { Traffic } from "@/server/traffic";

const n = (x: number) => x.toLocaleString("en-US");
const shortDay = (d: string) => new Date(`${d}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short" });

/** Visitors and app installs (Admin → Overview). */
export function TrafficCard({ t }: { t: Traffic }) {
  const max = Math.max(1, ...t.daily.map((d) => d.visitors));
  const tiles: [string, string, string][] = [
    ["Visitors today", n(t.visitors.today), `${n(t.visits.today)} visits`],
    ["Visitors, 7 days", n(t.visitors.week), `${n(t.visits.week)} visits`],
    ["Visitors, 30 days", n(t.visitors.month), `${n(t.visits.month)} visits`],
    ["App installs", n(t.installs.total), `${n(t.installs.week)} in the last 7 days`],
    ["APK downloads", n(t.apkDownloads.total), `${n(t.apkDownloads.week)} in the last 7 days`],
    ["App opens today", n(t.appOpensToday), "sessions in the installed app"],
  ];
  const list = (title: string, rows: { label: string; n: number }[], empty: string) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-xs font-bold uppercase tracking-wide text-muted">{title}</span>
      {rows.length === 0 ? (
        <span className="text-sm text-muted">{empty}</span>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
          {rows.map((r) => (
            <li key={r.label} className="flex justify-between gap-2">
              <span className="truncate">{r.label}</span>
              <strong className="tabular-nums">{n(r.n)}</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>Visitors and app installs</CardTitle>
        <span className="flex items-center gap-3 text-xs text-muted">
          <span className="flex items-center gap-1">
            <FaAndroid aria-hidden /> {n(t.installs.android)}
          </span>
          <span className="flex items-center gap-1">
            <FaApple aria-hidden /> {n(t.installs.ios)}
          </span>
          <span className="flex items-center gap-1">
            <FaDesktop aria-hidden /> {n(t.installs.desktop)}
          </span>
        </span>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-3">
        {tiles.map(([label, value, sub], i) => (
          <div key={label} className="flex flex-col gap-0.5 rounded-lg bg-field p-3">
            <span className="flex items-center gap-1.5 text-xs text-muted">
              {i === 3 ? <FaDownload aria-hidden /> : <FaUsers aria-hidden />} {label}
            </span>
            <span className="text-2xl font-extrabold tabular-nums">{value}</span>
            <span className="text-xs text-muted">{sub}</span>
          </div>
        ))}
      </div>
      <figure className="m-0 flex flex-col gap-2" aria-label="Visitors per day, last 14 days">
        <figcaption className="text-xs font-bold uppercase tracking-wide text-muted">Visitors per day · last 14 days</figcaption>
        <div className="flex h-32 items-end gap-1">
          {t.daily.map((d) => (
            <div key={d.day} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end" title={`${shortDay(d.day)}: ${n(d.visitors)} visitors, ${n(d.installs)} installs`}>
              <div className="rounded-t-[4px] bg-orange" style={{ height: `${Math.max(2, (d.visitors / max) * 100)}%` }} />
              {d.installs > 0 && <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[10px] font-bold text-success">+{d.installs}</span>}
            </div>
          ))}
        </div>
        <div className="flex justify-between text-[11px] text-muted">
          <span>{t.daily[0] ? shortDay(t.daily[0].day) : ""}</span>
          <span>Green numbers: app installs that day</span>
          <span>{t.daily.at(-1) ? shortDay(t.daily.at(-1)!.day) : ""}</span>
        </div>
      </figure>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {list("Top pages · 7 days", t.topPages.map((r) => ({ label: r.path, n: r.n })), "No visits yet")}
        {list("Coming from · 7 days", t.topReferrers.map((r) => ({ label: r.site, n: r.n })), "Direct visits only so far")}
        {list("Where · 7 days", t.topPlaces.map((r) => ({ label: r.place, n: r.n })), "No visits yet")}
        {list("Devices · 7 days", t.devices.map((r) => ({ label: r.device, n: r.n })), "No visits yet")}
      </div>
      <p className="m-0 text-xs text-muted">Counted without IP addresses or tracking cookies: a visitor is one browser. Admins and bots are left out. Counting started on 10 October 2026.</p>
    </Card>
  );
}
