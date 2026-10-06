"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createAdminAccount, type MemberActionState } from "@/app/actions/members";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";

export function CreateAdminForm() {
  const [state, onSubmit, pending] = useFormAction<MemberActionState>(createAdminAccount);
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) {
      ref.current?.reset();
      router.refresh();
    }
  }, [state, router]);

  return (
    <form ref={ref} onSubmit={onSubmit} className="flex flex-col gap-3">
      {state?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
          {state.success}
        </p>
      )}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,210px),1fr))] gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Full name
          <input name="name" required minLength={2} maxLength={100} className={input} autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Email
          <input name="email" type="email" required className={input} autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Role
          <select name="role" defaultValue="support_admin" className={input}>
            <option value="support_admin">Support Admin</option>
            <option value="kyc_admin">KYC Admin</option>
            <option value="finance_admin">Finance Admin</option>
            <option value="investment_admin">Sportsbook Admin</option>
            <option value="super_admin">Super Admin</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Temporary password
          <input name="password" type="text" required minLength={10} maxLength={200} className={`${input} font-mono`} autoComplete="off" placeholder="At least 10 characters" />
        </label>
      </div>
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Creating…" : "Create admin"}
      </button>
    </form>
  );
}
