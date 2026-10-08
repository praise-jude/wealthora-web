"use client";

import Link from "next/link";
import { useActionState } from "react";
import { changePassword, requestPasswordReset, resetPassword, type PasswordState } from "@/app/actions/password";
import { Button } from "@/components/ui/Button";
import { fieldClass } from "./AuthForm";
import { MIN_PASSWORD } from "@/lib/password";
import { PasswordInput } from "@/components/ui/PasswordInput";

function Messages({ state }: { state: PasswordState }) {
  return (
    <>
      {state?.error && (
        <p role="alert" className="m-0 rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 rounded-lg border border-success/30 bg-success-tint px-4 py-3 text-sm leading-relaxed text-success">
          {state.success}
        </p>
      )}
    </>
  );
}

const hint = <span className="text-xs font-normal text-muted">At least {MIN_PASSWORD} characters. Don&apos;t use your name or email.</span>;

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(requestPasswordReset, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Messages state={state} />
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Email
        <input name="email" type="email" required autoComplete="email" className={fieldClass} placeholder="you@example.com" />
      </label>
      <Button type="submit" size="lg" disabled={pending} className="w-full hover:scale-100">
        {pending ? "Sending…" : "Send reset link"}
      </Button>
      <p className="m-0 text-center text-sm text-body">
        Remembered it? <Link href="/sign-in" className="font-semibold">Back to sign in</Link>
      </p>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(resetPassword, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <Messages state={state} />
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        New password
        <PasswordInput name="next" required minLength={MIN_PASSWORD} autoComplete="new-password" className={fieldClass} />
        {hint}
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Confirm new password
        <PasswordInput name="confirm" required minLength={MIN_PASSWORD} autoComplete="new-password" className={fieldClass} />
      </label>
      <Button type="submit" size="lg" disabled={pending} className="w-full hover:scale-100">
        {pending ? "Saving…" : "Set new password"}
      </Button>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, undefined);
  return (
    <form action={action} className="flex max-w-md flex-col gap-4">
      <Messages state={state} />
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Current password
        <PasswordInput name="current" required autoComplete="current-password" className={fieldClass} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        New password
        <PasswordInput name="next" required minLength={MIN_PASSWORD} autoComplete="new-password" className={fieldClass} />
        {hint}
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Confirm new password
        <PasswordInput name="confirm" required minLength={MIN_PASSWORD} autoComplete="new-password" className={fieldClass} />
      </label>
      <Button type="submit" disabled={pending} className="w-fit hover:scale-100">
        {pending ? "Updating…" : "Change password"}
      </Button>
      <p className="m-0 text-xs leading-relaxed text-muted">Changing your password signs out every other device.</p>
    </form>
  );
}
