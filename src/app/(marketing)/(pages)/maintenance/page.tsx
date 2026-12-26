import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FaScrewdriverWrench } from "react-icons/fa6";
import { signOut } from "@/app/actions/auth";
import { Button, ButtonLink } from "@/components/ui/Button";
import { getCurrentUser } from "@/server/auth";
import { isAdminRole } from "@/server/rbac";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Back soon", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** What members see while maintenance mode is on. If it is off, nobody has a reason to be here. */
export default async function MaintenancePage() {
  const [settings, user] = await Promise.all([getSettings().catch(() => null), getCurrentUser().catch(() => null)]);
  if (settings && !settings.maintenanceMode) redirect(user ? "/dashboard" : "/");
  const admin = user && isAdminRole(user.role);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-5 px-6 py-16 text-center">
      <span className="grid size-16 place-items-center rounded-2xl bg-orange-tint text-2xl text-orange" aria-hidden>
        <FaScrewdriverWrench />
      </span>
      <h1 className="m-0 text-3xl font-extrabold">We&apos;ll be back soon</h1>
      <p className="m-0 text-base leading-relaxed text-body" data-testid="maintenance-message">
        {settings?.maintenanceMessage || "We are making improvements to Wealthora Bet. Please check back shortly."}
      </p>
      <p className="m-0 text-sm text-muted">Your funds and balances are safe and nothing has changed on your account.</p>
      <div className="flex flex-wrap justify-center gap-3">
        {admin && (
          <ButtonLink href="/admin" size="sm">
            Go to the Admin Centre
          </ButtonLink>
        )}
        {user && (
          <form action={signOut}>
            <Button type="submit" variant="outline" size="sm" className="hover:scale-100">
              Sign out
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
