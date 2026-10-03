import type { Metadata } from "next";
import Link from "next/link";
import { MediaLibrary } from "@/components/admin/MediaLibrary";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { listMedia } from "@/server/media";

export const metadata: Metadata = { title: "Content" };

export default async function AdminContentPage() {
  await requireAdmin("content.manage");
  const items = await listMedia().catch(() => []);
  return (
    <>
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Photo library</CardTitle>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Upload property photos here, then choose them in <Link href="/admin/properties">Properties</Link>. Uploaded photos are public on the website. Only upload pictures you own or have the right to use.
        </p>
        <MediaLibrary items={items} />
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
