"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { changeRole, reactivateMember, renameMember, resetTwoStep, signOutMember, suspendMember, type MemberActionState } from "@/app/actions/members";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const roles = [
  ["user", "Member (no admin access)"],
  ["super_admin", "Super Admin"],
  ["finance_admin", "Finance Admin"],
  ["kyc_admin", "KYC Admin"],
  ["investment_admin", "Sportsbook Admin"],
  ["support_admin", "Support Admin"],
] as const;

function Msg({ state }: { state: MemberActionState }) {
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

function useDone(state: MemberActionState, reset?: boolean) {
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.success) {
      if (reset) ref.current?.reset();
      router.refresh();
    }
  }, [state, reset, router]);
  return ref;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-t border-line-soft pt-5 first:border-t-0 first:pt-0">
      <div className="flex flex-col gap-0.5">
        <h3 className="m-0 text-sm font-bold">{title}</h3>
        {hint && <p className="m-0 text-xs leading-relaxed text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Rename({ id, name }: { id: string; name: string }) {
  const [state, onSubmit, pending] = useFormAction<MemberActionState>(renameMember);
  const ref = useDone(state);
  return (
    <Section title="Name" hint="Fix a spelling mistake. Their email and wallets are not affected.">
      <form ref={ref} onSubmit={onSubmit} className="flex flex-col gap-2.5">
        <Msg state={state} />
        <input type="hidden" name="id" value={id} />
        <div className="flex gap-2">
          <input name="name" required minLength={2} maxLength={100} defaultValue={name} className={input} />
          <button type="submit" disabled={pending} className="h-10 flex-none rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink hover:border-orange hover:text-orange disabled:opacity-60">
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Section>
  );
}

function SignOut({ id, sessions }: { id: string; sessions: number }) {
  const [state, onSubmit, pending] = useFormAction<MemberActionState>(signOutMember);
  const ref = useDone(state);
  return (
    <Section title="Devices" hint={sessions ? `Signed in on at least one device right now.` : "Not signed in anywhere right now."}>
      <form ref={ref} onSubmit={onSubmit} className="flex flex-col gap-2.5">
        <Msg state={state} />
        <input type="hidden" name="id" value={id} />
        <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink hover:border-orange hover:text-orange disabled:opacity-60">
          {pending ? "Signing out…" : "Sign out of all devices"}
        </button>
      </form>
    </Section>
  );
}

function Suspend({ id, suspended, isSelf }: { id: string; suspended: boolean; isSelf: boolean }) {
  const [state, onSubmit, pending] = useFormAction<MemberActionState>(suspended ? reactivateMember : suspendMember);
  const ref = useDone(state, true);
  return (
    <Section
      title={suspended ? "Account is suspended" : "Suspend account"}
      hint={suspended ? "They can't sign in. Reactivate to let them back in." : "Blocks sign-in immediately and signs them out everywhere. Their money and history stay as they are."}
    >
      {isSelf ? (
        <p className="m-0 text-xs text-muted">You can&apos;t suspend your own account.</p>
      ) : (
        <form ref={ref} onSubmit={onSubmit} className="flex flex-col gap-2.5">
          <Msg state={state} />
          <input type="hidden" name="id" value={id} />
          <input name="reason" required minLength={5} maxLength={300} className={input} placeholder="Reason (stored in the audit log)" aria-label="Reason" />
          <button
            type="submit"
            disabled={pending}
            className={`h-10 w-fit rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-60 ${suspended ? "bg-blue hover:bg-blue-800" : "bg-danger hover:opacity-90"}`}
          >
            {pending ? "Saving…" : suspended ? "Reactivate account" : "Suspend account"}
          </button>
        </form>
      )}
    </Section>
  );
}

function TwoStep({ id, on, isSelf }: { id: string; on: boolean; isSelf: boolean }) {
  const [state, onSubmit, pending] = useFormAction<MemberActionState>(resetTwoStep);
  const ref = useDone(state, true);
  return (
    <Section
      title={on ? "Two-step login is on" : "Two-step login is off"}
      hint={on ? "If they lost their phone and their recovery codes, you can turn it off so they can sign in with their password and set it up again. Check who they are first." : "They sign in with their password only."}
    >
      <Msg state={state} />
      {on &&
        (isSelf ? (
          <p className="m-0 text-xs text-muted">Manage your own two-step login in your Settings.</p>
        ) : (
          <form ref={ref} onSubmit={onSubmit} className="flex flex-col gap-2.5">
            <input type="hidden" name="id" value={id} />
            <input name="reason" required minLength={5} maxLength={300} className={input} placeholder="How you checked it is really them (audit log)" aria-label="Reason" />
            <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink hover:border-danger hover:text-danger disabled:opacity-60">
              {pending ? "Saving…" : "Reset two-step login"}
            </button>
          </form>
        ))}
    </Section>
  );
}

function Role({ id, role, isSelf }: { id: string; role: string; isSelf: boolean }) {
  const [state, onSubmit, pending] = useFormAction<MemberActionState>(changeRole);
  const ref = useDone(state);
  return (
    <Section title="Role" hint="Super admins only. The person is signed out so the new role applies cleanly.">
      {isSelf ? (
        <p className="m-0 text-xs text-muted">You can&apos;t change your own role.</p>
      ) : (
        <form ref={ref} onSubmit={onSubmit} className="flex flex-col gap-2.5">
          <Msg state={state} />
          <input type="hidden" name="id" value={id} />
          <div className="flex gap-2">
            <select name="role" defaultValue={role} className={input}>
              {roles.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <button type="submit" disabled={pending} className="h-10 flex-none rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink hover:border-orange hover:text-orange disabled:opacity-60">
              {pending ? "Saving…" : "Change"}
            </button>
          </div>
        </form>
      )}
    </Section>
  );
}

/** Everything an admin can do to one member. The server re-checks permissions on every action. */
export function MemberControls({
  id,
  name,
  role,
  suspended,
  sessions,
  twoStep,
  isSelf,
  canManage,
  canChangeRole,
}: {
  id: string;
  name: string;
  role: string;
  suspended: boolean;
  sessions: number;
  twoStep: boolean;
  isSelf: boolean;
  canManage: boolean;
  canChangeRole: boolean;
}) {
  return (
    <div className="flex flex-col gap-5">
      {canManage ? (
        <>
          <Rename id={id} name={name} />
          <SignOut id={id} sessions={sessions} />
          <TwoStep id={id} on={twoStep} isSelf={isSelf} />
          <Suspend id={id} suspended={suspended} isSelf={isSelf} />
        </>
      ) : (
        <p className="m-0 text-sm text-muted">Your role can view members but not change them.</p>
      )}
      {canChangeRole && <Role id={id} role={role} isSelf={isSelf} />}
    </div>
  );
}
