"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn, signUp, type AuthState } from "@/app/actions/auth";
import { Button } from "@/components/ui/Button";
import { en, type Dict } from "@/lib/i18n/en";
import { PasswordInput } from "@/components/ui/PasswordInput";

export const fieldClass =
  "h-12 w-full rounded-xl border border-line bg-field px-4 text-[15px] font-normal text-ink placeholder:text-muted focus:border-orange focus:outline-none";

/** Sign-in and sign-up form. `t` holds its words in the visitor's chosen language (English by default). */
export function AuthForm({ mode, next, referral, notice, t = en.auth }: { mode: "sign-in" | "sign-up"; next?: string; referral?: string; notice?: string; t?: Dict["auth"] }) {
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
          {t.fullName}
          <input name="name" required autoComplete="name" defaultValue={f.name} className={fieldClass} placeholder={t.namePh} maxLength={100} />
        </label>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {t.email}
        <input name="email" type="email" required autoComplete="email" defaultValue={f.email} className={fieldClass} placeholder="you@example.com" />
      </label>
      {isSignUp && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          {t.phone}
          <input name="phone" type="tel" required autoComplete="tel" inputMode="tel" defaultValue={f.phone} className={fieldClass} placeholder="0801 234 5678" maxLength={20} />
          <span className="text-xs font-normal text-muted">{t.phoneHelp}</span>
        </label>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {t.password}
        <PasswordInput
          name="password"
         
          required
          minLength={isSignUp ? 10 : undefined}
          autoComplete={isSignUp ? "new-password" : "current-password"}
          className={fieldClass}
        />
        {isSignUp && <span className="text-xs font-normal text-muted">{t.passwordHelp}</span>}
        {!isSignUp && (
          <Link href="/forgot-password" className="w-fit text-xs font-semibold">
            {t.forgot}
          </Link>
        )}
      </label>
      {isSignUp && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          <span>
            {t.referral} <span className="font-normal text-muted">{t.optional}</span>
          </span>
          <input name="referral" defaultValue={f.referral ?? referral} className={`${fieldClass} uppercase`} placeholder="WEALTH-XXX00" maxLength={20} />
        </label>
      )}
      {isSignUp && (
        <label className="flex items-start gap-2.5 text-[13px] leading-relaxed text-body">
          <input type="checkbox" name="adult" required className="mt-1 size-4 accent-orange" />
          <span>
            <strong className="text-ink">{t.adultStrong}</strong> {t.adultRest}
          </span>
        </label>
      )}
      {isSignUp && (
        <label className="flex items-start gap-2.5 text-[13px] leading-relaxed text-body">
          <input type="checkbox" name="terms" required className="mt-1 size-4 accent-orange" />
          <span>
            {t.termsA} <Link href="/legal/terms">{t.terms}</Link> {t.termsAnd} <Link href="/legal/privacy">{t.privacy}</Link>
            {t.termsB} <Link href="/legal/risk-disclosure">{t.risk}</Link>.
          </span>
        </label>
      )}
      <Button type="submit" size="lg" disabled={pending} className="mt-2 w-full hover:scale-100">
        {pending ? t.wait : isSignUp ? t.submitUp : t.submitIn}
      </Button>
      <p className="m-0 text-center text-sm text-body">
        {isSignUp ? (
          <>
            {t.haveAccount}{" "}
            <Link href="/sign-in" className="font-semibold">
              {t.submitIn}
            </Link>
          </>
        ) : (
          <>
            {t.newHere}{" "}
            <Link href="/sign-up" className="font-semibold">
              {t.createAnAccount}
            </Link>
          </>
        )}
      </p>
    </form>
  );
}
