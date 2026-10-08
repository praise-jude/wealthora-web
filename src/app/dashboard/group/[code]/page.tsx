import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GroupTicket } from "@/components/dashboard/GroupTicket";
import { site } from "@/lib/site";
import { requireUser } from "@/server/auth";
import { groupView, sweepGroups } from "@/server/groups";
import { betLimits, getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Group ticket" };
export const dynamic = "force-dynamic";

export default async function GroupPage({ params }: PageProps<"/dashboard/group/[code]">) {
  const user = await requireUser();
  const { code } = await params;
  if (!/^[A-Za-z2-9]{6}$/.test(code)) notFound();
  const cfg = await getSettings();
  const rules = { limits: betLimits(cfg), boost: cfg.accaBoost, boostTop: cfg.accaBoostTop };
  // Tickets whose joining time is up are placed (or refunded) first.
  await sweepGroups(rules).catch(() => 0);
  const g = await groupView(code, user.id, rules);
  if (!g) notFound();
  return (
    <>
      <Link href="/dashboard/group" prefetch={false} className="w-fit text-sm">
        ← Group tickets
      </Link>
      <GroupTicket g={g} link={`${site.url}/dashboard/group/${g.code}`} minStake={rules.limits.minStake} />
    </>
  );
}
