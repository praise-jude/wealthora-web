import type { Metadata } from "next";
import { FaCircleCheck, FaCircleXmark } from "react-icons/fa6";
import { ButtonLink } from "@/components/ui/Button";
import { confirmEmail } from "@/server/emailverify";
import { forget } from "@/server/appwrite";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const { t } = await searchParams;
  const userId = typeof t === "string" ? await confirmEmail(t).catch(() => null) : null;
  if (userId) forget(`ecp:${userId}`);
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(48px,8vw,96px)]">
      <div className="mx-auto flex max-w-[520px] flex-col items-center gap-4 text-center">
        {userId ? <FaCircleCheck aria-hidden className="text-5xl text-success" /> : <FaCircleXmark aria-hidden className="text-5xl text-danger" />}
        <h1 className="m-0 text-[clamp(24px,4vw,32px)] font-extrabold">{userId ? "Email confirmed" : "That link doesn't work"}</h1>
        <p className="m-0 leading-relaxed text-body">
          {userId
            ? "Thanks! Your email address is confirmed, so withdrawals and sending money are open on your account."
            : "It may have expired (links last 24 hours) or already been used. Sign in and press “Send the link again” at the top of your dashboard."}
        </p>
        <ButtonLink href="/dashboard" shape="lg">
          Go to my dashboard
        </ButtonLink>
      </div>
    </section>
  );
}
