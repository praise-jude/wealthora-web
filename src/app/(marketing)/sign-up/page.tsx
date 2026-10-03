import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/landing/AuthForm";
import { AuthPhoto } from "@/components/landing/PhotoBanners";
import { getCurrentUser } from "@/server/auth";

export const metadata: Metadata = { title: "Create account" };

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  const { ref } = await searchParams;
  if (await getCurrentUser()) redirect("/dashboard");

  return (
    <section className="bg-page px-[clamp(20px,4vw,80px)] py-[clamp(48px,8vw,96px)]">
      <div className="mx-auto grid max-w-[1000px] items-stretch gap-8 lg:grid-cols-2">
      <AuthPhoto name="hotel.webp" alt="A luxury hotel with a pool at sunset" />
      <div className="mx-auto flex w-full max-w-[440px] flex-col gap-6 rounded-lg border border-line bg-card p-[clamp(20px,4vw,36px)] shadow-card">
        <div className="flex flex-col gap-1.5">
          <h1 className="m-0 text-2xl font-extrabold">Start Your Wealthora Journey</h1>
          <p className="m-0 text-sm text-body">Create your account in minutes. Verify once, then explore everything you&apos;re eligible for.</p>
        </div>
        <AuthForm mode="sign-up" referral={typeof ref === "string" ? ref : undefined} />
      </div>
      </div>
    </section>
  );
}
