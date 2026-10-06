"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { fundCustomerAction, redeemCashAction, registerCustomerAction, type RegisterState, type ShopState } from "@/app/actions/shop";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";
const submit = "h-11 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60";

function Notice({ state }: { state: ShopState }) {
  return (
    <>
      {state?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm font-semibold text-success">
          {state.success}
        </p>
      )}
    </>
  );
}

function useDone(state: ShopState) {
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) {
      ref.current?.reset();
      router.refresh();
    }
  }, [state, router]);
  return ref;
}

/** The customer paid cash: send the same amount to their wallet. */
export function FundCustomerForm() {
  const [state, onSubmit, pending] = useFormAction<ShopState>(fundCustomerAction);
  const ref = useDone(state);
  return (
    <form ref={ref} onSubmit={onSubmit} className="flex flex-col gap-3">
      <Notice state={state} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        <label className={label}>
          Customer&apos;s phone number or email
          <input name="customer" required className={input} placeholder="0801 234 5678" autoComplete="off" />
        </label>
        <label className={label}>
          Amount (₦)
          <input name="amount" inputMode="decimal" required className={input} placeholder="5000" autoComplete="off" />
        </label>
      </div>
      <label className="flex items-start gap-2.5 text-xs leading-relaxed text-body">
        <input type="checkbox" name="cash" required className="mt-0.5 size-4 accent-orange" />
        <span>I have received this amount in cash from the customer. It comes out of my balance now and can&apos;t be undone.</span>
      </label>
      <button type="submit" disabled={pending} className={submit}>
        {pending ? "Sending…" : "Fund customer"}
      </button>
    </form>
  );
}

/** The customer shows a cash code: accept it, then pay them. */
export function PayCashForm() {
  const [state, onSubmit, pending] = useFormAction<ShopState>(redeemCashAction);
  const ref = useDone(state);
  return (
    <form ref={ref} onSubmit={onSubmit} className="flex flex-col gap-3">
      <Notice state={state} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        <label className={label}>
          Customer&apos;s phone number or email
          <input name="customer" required className={input} placeholder="0801 234 5678" autoComplete="off" />
        </label>
        <label className={label}>
          8-digit cash code
          <input name="code" required inputMode="numeric" maxLength={9} className={`${input} font-mono tracking-widest`} placeholder="12345678" autoComplete="off" />
        </label>
      </div>
      <p className="m-0 text-xs leading-relaxed text-muted">Only hand over cash after this screen says the code was accepted. The amount is set by the customer and shown here once it is accepted.</p>
      <button type="submit" disabled={pending} className={submit}>
        {pending ? "Checking…" : "Accept code"}
      </button>
    </form>
  );
}

/** Open an account for a customer at the counter. */
export function RegisterCustomerForm() {
  const [state, onSubmit, pending] = useFormAction<RegisterState>(registerCustomerAction);
  // Kept here so the password stays on screen when the page refreshes its lists.
  const [created, setCreated] = useState<{ name: string; email: string; password: string } | null>(null);
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.created) setCreated(state.created);
  }
  useEffect(() => {
    if (state?.created) {
      ref.current?.reset();
      router.refresh();
    }
  }, [state, router]);

  if (created)
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-peach bg-orange-tint p-4 text-sm">
        <p className="m-0 font-bold">Account opened for {created.name}. Give them these details now; the password is not shown again.</p>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
          <dt className="text-muted">Email</dt>
          <dd className="m-0 break-all font-semibold">{created.email}</dd>
          <dt className="text-muted">Temporary password</dt>
          <dd className="m-0 break-all font-mono font-bold">{created.password}</dd>
        </dl>
        <p className="m-0 text-xs leading-relaxed text-body">Ask them to sign in and change the password in Settings straight away, then verify their identity so they can withdraw.</p>
        <button type="button" onClick={() => setCreated(null)} className="h-9 w-fit rounded-md border border-line bg-card px-4 text-xs font-semibold text-ink hover:border-orange hover:text-orange">
          Done, register another
        </button>
      </div>
    );

  return (
    <form ref={ref} onSubmit={onSubmit} className="flex flex-col gap-3">
      {state?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        <label className={label}>
          Full name (as on their ID)
          <input name="name" required minLength={2} maxLength={100} className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Phone number
          <input name="phone" type="tel" required maxLength={20} className={input} placeholder="0801 234 5678" autoComplete="off" />
        </label>
        <label className={label}>
          Email
          <input name="email" type="email" required className={input} autoComplete="off" />
        </label>
      </div>
      <label className="flex items-start gap-2.5 text-xs leading-relaxed text-body">
        <input type="checkbox" name="adult" required className="mt-0.5 size-4 accent-orange" />
        <span>I have checked that this customer is 18 or older, and they accept the Terms and Privacy policy.</span>
      </label>
      <button type="submit" disabled={pending} className={submit}>
        {pending ? "Opening…" : "Register customer"}
      </button>
    </form>
  );
}
