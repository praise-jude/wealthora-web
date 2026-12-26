import type { Metadata } from "next";
import Link from "next/link";
import { checkResetToken } from "@/app/actions/password";
import { ResetPasswordForm } from "@/components/landing/PasswordForms";
import { ButtonLink } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Reset password", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  const t = typeof token === "string" ? token : "";
  const valid = t ? await checkResetToken(t) : false;

  return (
    <section className="bg-page px-[clamp(20px,4vw,80px)] py-[clamp(48px,8vw,96px)]">
      <div className="mx-auto flex max-w-[440px] flex-col gap-6 rounded-lg border border-line bg-card p-[clamp(20px,4vw,36px)] shadow-card">
        {valid ? (
          <>
            <div className="flex flex-col gap-1.5">
              <h1 className="m-0 text-2xl font-extrabold">Choose a new password</h1>
              <p className="m-0 text-sm text-body">You&apos;ll be signed out of every device and asked to sign in again.</p>
            </div>
            <ResetPasswordForm token={t} />
          </>
        ) : (
          <>
            <div className="flex flex-col gap-1.5">
              <h1 className="m-0 text-2xl font-extrabold">This link has expired</h1>
              <p className="m-0 text-sm leading-relaxed text-body">Reset links work once and last 30 minutes. Request a new one and use the latest email.</p>
            </div>
            <ButtonLink href="/forgot-password" size="lg">
              Get a new link
            </ButtonLink>
            <p className="m-0 text-center text-sm text-body">
              <Link href="/sign-in" className="font-semibold">Back to sign in</Link>
            </p>
          </>
        )}
      </div>
    </section>
  );
}
