"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { submitKyc, type KycState } from "@/app/actions/kyc";
import { Button } from "@/components/ui/Button";
import { fieldClass } from "@/components/landing/AuthForm";

/** `ids` = the ID documents accepted in the member's country (Nigeria: NIN first; Ghana: Ghana Card; Kenya: National ID). */
export function KycForm({ ids = ["NIN", "BVN", "International passport", "Driver's licence"] }: { ids?: string[] }) {
  const [state, action, pending] = useActionState<KycState, FormData>(submitKyc, undefined);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  if (state?.success)
    return (
      <p role="status" className="m-0 rounded-lg border border-success/30 bg-success-tint px-4 py-3 text-sm text-success">
        {state.success}
      </p>
    );

  return (
    <form action={action} className="flex flex-col gap-3.5">
      {state?.error && (
        <p role="alert" className="m-0 rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Date of birth
        <input name="dob" type="date" required autoComplete="bday" className={fieldClass} />
        <span className="text-xs font-normal text-muted">You must be 18 or older. It must match your ID.</span>
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        ID type
        <select name="idType" required className={fieldClass} defaultValue={ids[0]}>
          {ids.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        ID number
        <input name="idNumber" required minLength={6} maxLength={20} autoComplete="off" className={fieldClass} />
        <span className="text-xs font-normal text-muted">We keep only the last 4 characters, plus a scrambled fingerprint that stops one ID being used on two accounts. Each person can have one account.</span>
      </label>
      <label className="flex items-start gap-2.5 text-[13px] leading-relaxed text-body">
        <input type="checkbox" name="consent" required className="mt-1 size-4 accent-orange" />
        These details are mine and accurate. I consent to identity verification under the KYC policy.
      </label>
      <Button type="submit" disabled={pending} className="hover:scale-100">
        {pending ? "Submitting…" : "Submit for verification"}
      </Button>
    </form>
  );
}
