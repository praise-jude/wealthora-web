"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { addBankAccount, pairMember, setBankAccountStatus, type AdminActionState } from "@/app/actions/bank";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { BANK_CURRENCIES } from "@/lib/currency";
import { formatMoney, type CurrencyCode } from "@/lib/format";
import { useFormAction } from "@/lib/useFormAction";
import type { BankAccountAdmin, PairingAdmin } from "@/lib/types";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";

function Msg({ state }: { state: AdminActionState }) {
  return (
    <>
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
    </>
  );
}

function AddAccountForm() {
  const [state, onSubmit, pending] = useFormAction<AdminActionState>(addBankAccount);
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.success) {
      formRef.current?.reset(); // clear the form for the next account
      router.refresh();
    }
  }, [state, router]);
  return (
    <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-3">
      <Msg state={state} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Currency
          <select name="currency" defaultValue="NGN" className={input}>
            {BANK_CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Bank name
          <input name="bankName" required maxLength={100} className={input} placeholder="e.g. Providus Bank" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Account number
          <input name="accountNumber" required inputMode="numeric" maxLength={34} className={`${input} font-mono`} placeholder="10 digits (NGN) or IBAN" autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Account name
          <input name="accountName" required maxLength={150} className={input} placeholder="As the bank shows it" />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Note for members (optional)
        <input name="note" maxLength={300} className={input} placeholder="e.g. Transfers after 5pm are credited next business day" />
      </label>
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Adding…" : "Add account"}
      </button>
    </form>
  );
}

function PairForm({ accounts }: { accounts: BankAccountAdmin[] }) {
  const [state, onSubmit, pending] = useFormAction<AdminActionState>(pairMember);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  const active = accounts.filter((a) => a.status === "active");
  const [chosen, setChosen] = useState("");
  const picked = active.find((a) => a.id === chosen);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <Msg state={state} />
      {active.length === 0 && (
        <p role="status" className="m-0 rounded-md bg-orange-tint px-3 py-2 text-sm text-warning">
          There are no active bank accounts to pair with yet. Add your company bank account in the <a href="#add-account" className="font-semibold underline">Add a bank account</a> form above first, then come back here. Members also can&apos;t pay by bank transfer until one exists.
        </p>
      )}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Member email
          <input name="email" type="email" required className={input} placeholder="member@example.com" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Pay into
          <select name="accountId" required className={input} value={chosen} onChange={(e) => setChosen(e.target.value)} disabled={active.length === 0}>
            <option value="" disabled>
              {active.length === 0 ? "No bank accounts added yet" : "Choose an account"}
            </option>
            {active.map((a) => (
              <option key={a.id} value={a.id}>
                {a.currency} · {a.bankName} {a.accountNumber}
              </option>
            ))}
          </select>
        </label>
      </div>
      {picked && (
        <fieldset className="m-0 grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3 rounded-lg border border-line p-4">
          <legend className="px-2 text-xs font-bold">Account the member will pay into</legend>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Bank name
            <input readOnly value={picked.bankName} className="h-10 w-full rounded-lg border border-line bg-page px-3 text-sm font-semibold text-ink" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Account number
            <input readOnly value={picked.accountNumber} className="h-10 w-full rounded-lg border border-line bg-page px-3 text-sm font-semibold text-ink font-mono" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Account name
            <input readOnly value={picked.accountName} className="h-10 w-full rounded-lg border border-line bg-page px-3 text-sm font-semibold text-ink" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Currency
            <input readOnly value={picked.currency} className="h-10 w-full rounded-lg border border-line bg-page px-3 text-sm font-semibold text-ink" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Amount to pay ({picked.currency}, optional)
            <input name="amount" inputMode="decimal" className={input} placeholder="e.g. 250000" autoComplete="off" />
          </label>
          {picked.note && <p className="col-span-full m-0 text-xs text-muted">Note: {picked.note}</p>}
        </fieldset>
      )}
      <button type="submit" disabled={pending || active.length === 0 || !picked} className="h-10 w-fit rounded-lg bg-blue px-5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60">
        {pending ? "Pairing…" : "Pair member"}
      </button>
    </form>
  );
}

function StatusToggle({ account }: { account: BankAccountAdmin }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const next = account.status === "active" ? "disabled" : "active";
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const fd = new FormData();
          fd.set("id", account.id);
          fd.set("status", next);
          await setBankAccountStatus(fd);
          router.refresh();
        } finally {
          setBusy(false);
        }
      }}
      className="h-8 rounded-md border border-line bg-card px-3 text-xs font-semibold text-ink hover:border-orange hover:text-orange disabled:opacity-60"
    >
      {busy ? "…" : next === "disabled" ? "Disable" : "Enable"}
    </button>
  );
}

/** Bank accounts the company receives deposits in. Add them any time; members are paired automatically. */
export function BankAccountsAdmin({ accounts, pairings }: { accounts: BankAccountAdmin[]; pairings: PairingAdmin[] }) {
  return (
    <div className="flex flex-col gap-4">
      <Card id="add-account" className="flex scroll-mt-6 flex-col gap-4 p-5">
        <CardTitle>Add a bank account</CardTitle>
        <p className="m-0 text-xs leading-relaxed text-muted">
          Members choose how to pay and are paired with one of these accounts automatically (the one with the fewest members, per currency). Add as many as you like, in any currency. Use accounts in the company&apos;s own name.
        </p>
        <AddAccountForm />
      </Card>

      <Card className="flex flex-col gap-1.5 p-5">
        <CardTitle className="mb-2">Company bank accounts</CardTitle>
        {accounts.length === 0 ? (
          <p className="m-0 text-sm text-muted">No accounts yet. Members can&apos;t pay by bank transfer until you add one.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {accounts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft py-3 text-[13px] first:border-t-0">
                <span className="grid h-8 w-12 flex-none place-items-center rounded-md bg-blue-tint text-xs font-bold text-blue dark:text-series-actual">{a.currency}</span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold">
                    {a.bankName} · <span className="font-mono">{a.accountNumber}</span>
                  </span>
                  <span className="text-xs text-muted">
                    {a.accountName} · added {a.createdAt}
                    {a.note ? ` · ${a.note}` : ""}
                  </span>
                </div>
                <span className="text-xs text-muted">{a.members} member{a.members === 1 ? "" : "s"}</span>
                <StatusBadge tone={a.status === "active" ? "success" : "neutral"}>{a.status === "active" ? "Active" : "Disabled"}</StatusBadge>
                <StatusToggle account={a} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Pair a member with an account</CardTitle>
        <p className="m-0 text-xs leading-relaxed text-muted">Normally pairing is automatic. Use this to give a specific member a specific account. They&apos;re notified.</p>
        <PairForm accounts={accounts} />
        {pairings.length > 0 && (
          <ul className="m-0 mt-1 list-none p-0">
            {pairings.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-line-soft py-2 text-xs">
                <strong className="text-[13px]">{p.member}</strong>
                <span className="text-muted">{p.email}</span>
                <span className="ml-auto text-muted">
                  {p.expectedAmount ? `${formatMoney(p.expectedAmount, p.currency as CurrencyCode)} ` : ""}{p.currency} → {p.account} · {p.accepted ? "accepted" : "waiting for member"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
