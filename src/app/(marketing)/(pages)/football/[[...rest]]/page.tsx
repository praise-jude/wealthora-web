import { cookies } from "next/headers";
import { redirect } from "next/navigation";

/**
 * Old public /football links. Signed-in members go to the football hub in the dashboard. Visitors (and search engines) go to
 * the public Matches page: sending them into /dashboard showed up in Google Search Console as "Blocked by robots.txt".
 */
export default async function OldFootballLink({ params }: { params: Promise<{ rest?: string[] }> }) {
  const rest = (await params).rest ?? [];
  if (!(await cookies()).has("wh_session")) redirect("/matches");
  redirect(`/dashboard/football${rest.length ? `/${rest.map(encodeURIComponent).join("/")}` : ""}`);
}
