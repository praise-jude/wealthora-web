import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CodeForm } from "@/components/landing/CodeForm";
import { AuthPanel } from "@/components/landing/PhotoBanners";
import { photos } from "@/lib/data/photos";
import { getCurrentUser, readChallenge } from "@/server/auth";
import { isAdminRole } from "@/server/rbac";

export const metadata: Metadata = { title: "Enter your code", robots: { index: false } };

/** Second step of signing in, shown only to accounts with two-step login switched on. */
export default async function VerifySignInPage({ searchParams }: PageProps<"/sign-in/verify">) {
  const { next } = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(isAdminRole(user.role) ? "/admin" : "/dashboard");
  if (!(await readChallenge())) redirect("/sign-in");

  return (
    <section className="bg-page px-[clamp(20px,4vw,80px)] py-[clamp(48px,8vw,96px)]">
      <div className="mx-auto grid max-w-[1000px] items-stretch gap-8 lg:grid-cols-2">
        <AuthPanel photo={photos.swim.butterfly} />
        <div className="mx-auto flex w-full max-w-[440px] flex-col gap-6 rounded-lg border border-line bg-card p-[clamp(20px,4vw,36px)] shadow-card">
          <div className="flex flex-col gap-1.5">
            <h1 className="m-0 text-2xl font-extrabold">Enter your code</h1>
            <p className="m-0 text-sm text-body">Your password is right. Now open your authenticator app and enter the 6-digit code for Wealthora Bet.</p>
          </div>
          <CodeForm next={typeof next === "string" ? next : undefined} />
        </div>
      </div>
    </section>
  );
}
