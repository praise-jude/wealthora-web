import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/landing/PasswordForms";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <section className="bg-page px-[clamp(20px,4vw,80px)] py-[clamp(48px,8vw,96px)]">
      <div className="mx-auto flex max-w-[440px] flex-col gap-6 rounded-lg border border-line bg-card p-[clamp(20px,4vw,36px)] shadow-card">
        <div className="flex flex-col gap-1.5">
          <h1 className="m-0 text-2xl font-extrabold">Forgot your password?</h1>
          <p className="m-0 text-sm text-body">Enter your email and we&apos;ll send you a link to choose a new one.</p>
        </div>
        <ForgotPasswordForm />
      </div>
    </section>
  );
}
