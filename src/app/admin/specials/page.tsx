import type { Metadata } from "next";
import { SpecialsAdmin } from "@/components/admin/SpecialsAdmin";
import { Card, CardTitle } from "@/components/ui/Card";
import { clockNow } from "@/lib/virtual";
import { requireAdmin } from "@/server/auth";
import { adminSpecials, SPECIAL_CATEGORIES } from "@/server/specials";

export const metadata: Metadata = { title: "Specials" };
export const dynamic = "force-dynamic";

/** Hand-priced markets: write them, close them early, settle or void them. */
export default async function AdminSpecialsPage() {
  await requireAdmin("sportsbook.manage");
  const specials = await adminSpecials();
  const now = new Date(clockNow() + 3_600_000).toISOString().slice(0, 16);
  return (
    <Card className="flex flex-col gap-4 p-5">
      <CardTitle>Specials</CardTitle>
      <p className="m-0 max-w-3xl text-sm leading-relaxed text-body">
        Markets the feed doesn&apos;t carry: player specials, Super Eagles, BBNaija, elections (where the law allows) and novelty bets. Members see them under Specials until
        betting closes. When the result is official, settle on the winning option: winners are paid at once. Void refunds every stake. Switch the whole market off in Games →
        Game controls.
      </p>
      <SpecialsAdmin specials={specials} categories={[...SPECIAL_CATEGORIES]} now={now} nowMs={clockNow()} />
    </Card>
  );
}
