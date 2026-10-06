import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/landing/AuthForm";
import { AuthPanel } from "@/components/landing/PhotoBanners";
import { photos } from "@/lib/data/photos";
import { getCurrentUser } from "@/server/auth";

export const metadata: Metadata = { title: "Create account" };
const AFTER_SIGN_UP = ["/dashboard/agent"];

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  const { ref, next } = await searchParams;
  // Where a link may send someone once they have an account (the agent application).
  const after = typeof next === "string" && AFTER_SIGN_UP.includes(next) ? next : undefined;
  if (await getCurrentUser()) redirect(after ?? "/dashboard");

  return (
    <section className="bg-page px-[clamp(20px,4vw,80px)] py-[clamp(48px,8vw,96px)]">
      <div className="mx-auto grid max-w-[1000px] items-stretch gap-8 lg:grid-cols-2">
      <AuthPanel photo={photos.basketball.block} />
      <div className="mx-auto flex w-full max-w-[440px] flex-col gap-6 rounded-lg border border-line bg-card p-[clamp(20px,4vw,36px)] shadow-card">
        <div className="flex flex-col gap-1.5">
          <h1 className="m-0 text-2xl font-extrabold">Join Wealthora Bet</h1>
          <p className="m-0 text-sm text-body">Create your account in minutes and place your first bet. 18+ only.</p>
        </div>
        <AuthForm mode="sign-up" next={after} referral={typeof ref === "string" ? ref : undefined} />
      </div>
      </div>
    </section>
  );
}
