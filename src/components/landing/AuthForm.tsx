"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn, signUp, type AuthState } from "@/app/actions/auth";
import { Button } from "@/components/ui/Button";

export const fieldClass =
  "h-12 w-full rounded-xl border border-line bg-field px-4 text-[15px] font-normal text-ink placeholder:text-muted focus:border-orange focus:outline-none";

export function AuthForm({ mode, next, referral, notice }: { mode: "sign-in" | "sign-up"; next?: string; referral?: string; notice?: string }) {
  const isSignUp = mode === "sign-up";
  const [state, action, pending] = useActionState<AuthState, FormData>(isSignUp ? signUp : signIn, undefined);
  const f = state?.fields ?? {};

  return (
    <form action={action} className="flex flex-col gap-4">
      {next && <input type="hidden" name="next" value={next} />}
      {notice && (
        <p role="status" className="m-0 rounded-lg border border-success/30 bg-success-tint px-4 py-3 text-sm text-success">
          {notice}
        </p>
      )}
      {state?.error && (
        <p role="alert" className="m-0 rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      )}
      {isSignUp && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Full name
          <input name="name" required autoComplete="name" defaultValue={f.name} className={fieldClass} placeholder="As shown on your ID" maxLength={100} />
        </label>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Email
        <input name="email" type="email" required autoComplete="email" defaultValue={f.email} className={fieldClass} placeholder="you@example.com" />
      </label>
      {isSignUp && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Phone number
          <input name="phone" type="tel" required autoComplete="tel" inputMode="tel" defaultValue={f.phone} className={fieldClass} placeholder="0801 234 5678" maxLength={20} />
          <span className="text-xs font-normal text-muted">Nigerian numbers work as written. Outside Nigeria, start with + and your country code (for example +44 7700 900123).</span>
        </label>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Password
        <input
          name="password"
          type="password"
          required
          minLength={isSignUp ? 10 : undefined}
          autoComplete={isSignUp ? "new-password" : "current-password"}
          className={fieldClass}
        />
        {isSignUp && <span className="text-xs font-normal text-muted">At least 10 characters. Don&apos;t use your name or email.</span>}
        {!isSignUp && (
          <Link href="/forgot-password" className="w-fit text-xs font-semibold">
            Forgot password?
          </Link>
        )}
      </label>
      {isSignUp && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Referral code <span className="font-normal text-muted">(optional)</span>
          <input name="referral" defaultValue={f.referral ?? referral} className={`${fieldClass} uppercase`} placeholder="WEALTH-XXX00" maxLength={20} />
        </label>
      )}
      {isSignUp && (
        <label className="flex items-start gap-2.5 text-[13px] leading-relaxed text-body">
          <input type="checkbox" name="adult" required className="mt-1 size-4 accent-orange" />
          <span>
            <strong className="text-ink">I am 18 years old or older.</strong> I understand my identity and age will be checked before any withdrawal is paid.
          </span>
        </label>
      )}
      {isSignUp && (
        <label className="flex items-start gap-2.5 text-[13px] leading-relaxed text-body">
          <input type="checkbox" name="terms" required className="mt-1 size-4 accent-orange" />
          <span>
            I agree to the <Link href="/legal/terms">Terms</Link> and <Link href="/legal/privacy">Privacy policy</Link>, and I have read the{" "}
            <Link href="/legal/risk-disclosure">betting risk notice</Link>.
          </span>
        </label>
      )}
      <Button type="submit" size="lg" disabled={pending} className="mt-2 w-full hover:scale-100">
        {pending ? "Please wait…" : isSignUp ? "Create Account" : "Sign in"}
      </Button>
      <p className="m-0 text-center text-sm text-body">
        {isSignUp ? (
          <>
            Already have an account? <Link href="/sign-in" className="font-semibold">Sign in</Link>
          </>
        ) : (
          <>
            New to Wealthora Bet? <Link href="/sign-up" className="font-semibold">Create an account</Link>
          </>
        )}
      </p>
    </form>
  );
}
