import { redirect } from "next/navigation";

/** The football hub is for signed-in members: old public links go to the dashboard version (which asks visitors to sign in). */
export default async function OldFootballLink({ params }: { params: Promise<{ rest?: string[] }> }) {
  const rest = (await params).rest ?? [];
  redirect(`/dashboard/football${rest.length ? `/${rest.map(encodeURIComponent).join("/")}` : ""}`);
}
