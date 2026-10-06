"use client";

import Link from "next/link";
import { useActionState } from "react";
import { verifySignInCode, type AuthState } from "@/app/actions/auth";
import { Button } from "@/components/ui/Button";
import { fieldClass } from "./AuthForm";

/** The code step of signing in with two-step login. */
export function CodeForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(verifySignInCode, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      {next && <input type="hidden" name="next" value={next} />}
      {state?.error && (
        <p role="alert" className="m-0 rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Code
        <input name="code" required autoFocus autoComplete="one-time-code" inputMode="text" maxLength={20} className={`${fieldClass} font-mono tracking-widest`} placeholder="123456" />
        <span className="text-xs font-normal text-muted">Lost your phone? Enter one of the recovery codes you saved when you set this up. Each one works once.</span>
      </label>
      <Button type="submit" size="lg" disabled={pending} className="mt-2 w-full hover:scale-100">
        {pending ? "Checking…" : "Sign in"}
      </Button>
      <p className="m-0 text-center text-sm text-body">
        <Link href="/sign-in" className="font-semibold">
          Start again
        </Link>
      </p>
    </form>
  );
}
