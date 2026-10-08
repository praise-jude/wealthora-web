import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DuelCard } from "@/components/dashboard/Duels";
import { site } from "@/lib/site";
import { requireUser } from "@/server/auth";
import { duelByCode, sweepDuels } from "@/server/duels";

export const metadata: Metadata = { title: "Duel" };
export const dynamic = "force-dynamic";

export default async function DuelPage({ params, searchParams }: PageProps<"/dashboard/duels/[code]">) {
  const user = await requireUser();
  const { code } = await params;
  const sp = await searchParams;
  if (!/^[A-Za-z2-9]{6}$/.test(code)) notFound();
  await sweepDuels().catch(() => 0);
  const d = await duelByCode(code.toUpperCase());
  if (!d) notFound();
  return (
    <>
      <Link href="/dashboard/duels" prefetch={false} className="w-fit text-sm">
        ← Challenge a Friend
      </Link>
      <div className="max-w-2xl">
        <DuelCard d={d} me={user.id} link={`${site.url}/dashboard/duels/${d.code}`} isNew={sp.new === "1"} />
      </div>
    </>
  );
}
