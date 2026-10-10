import type { Metadata } from "next";
import Link from "next/link";
import { MediaLibrary } from "@/components/admin/MediaLibrary";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { listMedia } from "@/server/media";
import { getSettings } from "@/server/settings";
import { SponsorsAdmin } from "@/components/admin/SponsorsAdmin";
import { listSponsors } from "@/server/sponsors";
import { ReviewModeration } from "@/components/Reviews";
import { reviewsForAdmin } from "@/server/proof";

export const metadata: Metadata = { title: "Content" };

export default async function AdminContentPage() {
  await requireAdmin("content.manage");
  const [items, cfg, sponsors, reviews] = await Promise.all([listMedia().catch(() => []), getSettings(), listSponsors(false).catch(() => []), reviewsForAdmin().catch(() => [])]);
  return (
    <>
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Photo library</CardTitle>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Upload pictures for the site here. Uploaded photos are public on the website. Only upload pictures you own or have the right to use.
        </p>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          <strong>Landing page:</strong> press <em>Main picture</em> on one photo to show it behind the headline, and <em>Banner</em> on up to three more for the sliding banner. Wide photos (landscape) work best. With no photos chosen, the
          landing page shows its built-in football artwork. Avoid photos showing club badges, kit sponsors or recognisable players: those need the club&apos;s or the player&apos;s permission for a betting site.
        </p>
        <MediaLibrary items={items} hero={cfg.heroImage} banners={cfg.bannerImages} />
      </Card>
      <Card id="reviews" className="flex flex-col gap-4 p-5">
        <CardTitle>Member reviews</CardTitle>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Members leave reviews from their dashboard. Approved ones show on the home page and on the public record page (/proof). You can approve or hide a review, but not
          change its words: showing only real, unedited reviews keeps the site honest (and within advertising rules).
        </p>
        <ReviewModeration reviews={reviews} />
      </Card>
      <Card id="sponsors" className="flex flex-col gap-4 p-5">
        <CardTitle>Sponsors</CardTitle>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Sponsors&apos; logos show on the home page under &quot;Proudly supported by&quot;, with a link to their website. Under them, a &quot;Become a sponsor&quot; banner lets
          other companies contact you on WhatsApp or by email. Only add logos you have the sponsor&apos;s permission to use.
        </p>
        <SponsorsAdmin sponsors={sponsors} />
      </Card>

      <Card className="flex flex-col gap-2 p-5">
        <CardTitle>More content</CardTitle>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
          <li>
            <Link href="/admin/read-and-earn">Read &amp; Earn articles →</Link>
          </li>
          <li>
            <Link href="/admin/notifications">Send an announcement →</Link>
          </li>
          <li>
            <Link href="/admin/settings">Platform rules →</Link>
          </li>
        </ul>
      </Card>
    </>
  );
}
