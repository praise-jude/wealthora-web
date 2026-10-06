import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/landing/AuthForm";
import { AuthPanel } from "@/components/landing/PhotoBanners";
import { getCurrentUser } from "@/server/auth";
import { isAdminRole } from "@/server/rbac";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };
const AFTER_SIGN_UP = ["/dashboard/agent"];

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { next, reset, expired } = await searchParams;
  const user = await getCurrentUser();
  if (user) redirect(typeof next === "string" && AFTER_SIGN_UP.includes(next) ? next : isAdminRole(user.role) ? "/admin" : "/dashboard");

  return (
    <section className="bg-page px-[clamp(20px,4vw,80px)] py-[clamp(48px,8vw,96px)]">
      <div className="mx-auto grid max-w-[1000px] items-stretch gap-8 lg:grid-cols-2">
      <AuthPanel />
      <div className="mx-auto flex w-full max-w-[440px] flex-col gap-6 rounded-lg border border-line bg-card p-[clamp(20px,4vw,36px)] shadow-card">
        <div className="flex flex-col gap-1.5">
          <h1 className="m-0 text-2xl font-extrabold">Welcome back</h1>
          <p className="m-0 text-sm text-body">Sign in to place bets and manage your wallet.</p>
        </div>
        <AuthForm mode="sign-in" next={typeof next === "string" ? next : undefined} notice={reset === "1" ? "Password updated. Sign in with your new password." : expired === "1" ? "For your security that sign-in was stopped. Please sign in again." : undefined} />
      </div>
      </div>
    </section>
  );
}
