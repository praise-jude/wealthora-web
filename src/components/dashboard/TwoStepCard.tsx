"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { confirmTwoStep, newRecoveryCodes, startTwoStep, turnOffTwoStep, type TwoStepState } from "@/app/actions/twostep";
import { Button } from "@/components/ui/Button";
import { fieldClass } from "@/components/landing/AuthForm";
import { useFormAction } from "@/lib/useFormAction";
import { PasswordInput } from "@/components/ui/PasswordInput";

function Notice({ state }: { state: TwoStepState }) {
  return (
    <>
      {state?.error && (
        <p role="alert" className="m-0 rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 rounded-lg border border-success/30 bg-success-tint px-4 py-3 text-sm text-success">
          {state.success}
        </p>
      )}
    </>
  );
}

/** Recovery codes are shown once, right after they are made. */
function RecoveryCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-peach bg-orange-tint p-4">
      <p className="m-0 text-sm font-bold">Save these recovery codes now. They won&apos;t be shown again.</p>
      <p className="m-0 text-xs leading-relaxed text-body">If you lose your phone, each code signs you in once instead of the 6-digit code. Keep them somewhere safe that isn&apos;t your phone.</p>
      <ul className="m-0 grid list-none grid-cols-2 gap-x-6 gap-y-1.5 p-0 font-mono text-sm">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <button
        type="button"
        className="h-9 w-fit rounded-md border border-line bg-card px-4 text-xs font-semibold text-ink hover:border-orange hover:text-orange"
        onClick={() => navigator.clipboard?.writeText(codes.join("\n")).then(() => setCopied(true), () => {})}
      >
        {copied ? "Copied" : "Copy the codes"}
      </button>
    </div>
  );
}

const codeInput = (
  <label className="flex flex-col gap-1.5 text-sm font-semibold">
    Code from your authenticator app
    <input name="code" required autoComplete="one-time-code" maxLength={20} className={`${fieldClass} font-mono tracking-widest`} placeholder="123456" />
  </label>
);

function TurnOn({ onCodes }: { onCodes: (codes: string[]) => void }) {
  const [start, onStart, starting] = useFormAction<TwoStepState>(startTwoStep);
  const [confirm, onConfirm, confirming] = useFormAction<TwoStepState>(confirmTwoStep);
  // Hand the codes to the card itself: it stays on screen when the page refreshes and this form is replaced.
  useEffect(() => {
    if (confirm?.recoveryCodes) onCodes(confirm.recoveryCodes);
  }, [confirm, onCodes]);

  if (start?.setup)
    return (
      <form onSubmit={onConfirm} className="flex max-w-md flex-col gap-4">
        <Notice state={confirm} />
        <ol className="m-0 flex list-decimal flex-col gap-2 pl-5 text-sm leading-relaxed text-body">
          <li>Install an authenticator app on your phone if you don&apos;t have one (Google Authenticator, Microsoft Authenticator and Authy are free).</li>
          <li>In the app choose &quot;add account&quot; and scan this code.</li>
        </ol>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={start.setup.qr} alt="QR code to scan with your authenticator app" width={200} height={200} className="rounded-lg border border-line bg-white p-2" />
        <p className="m-0 text-xs leading-relaxed text-muted">
          Can&apos;t scan it? Type this key into the app instead: <span className="break-all font-mono text-ink">{start.setup.secret}</span>
        </p>
        {codeInput}
        <Button type="submit" disabled={confirming} className="w-fit hover:scale-100">
          {confirming ? "Checking…" : "Turn on two-step login"}
        </Button>
      </form>
    );

  return (
    <form onSubmit={onStart} className="flex max-w-md flex-col gap-4">
      <Notice state={start} />
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Your password
        <PasswordInput name="password" required autoComplete="current-password" className={fieldClass} />
      </label>
      <Button type="submit" disabled={starting} className="w-fit hover:scale-100">
        {starting ? "Checking…" : "Set up two-step login"}
      </Button>
    </form>
  );
}

function Manage({ recoveryLeft }: { recoveryLeft: number }) {
  const [codes, onCodes, makingCodes] = useFormAction<TwoStepState>(newRecoveryCodes);
  const [off, onOff, turningOff] = useFormAction<TwoStepState>(turnOffTwoStep);
  const [panel, setPanel] = useState<"" | "codes" | "off">("");
  const router = useRouter();
  useEffect(() => {
    if (off?.success) router.refresh();
  }, [off, router]);

  return (
    <div className="flex max-w-md flex-col gap-4">
      <p className="m-0 text-sm text-body">
        You have <strong>{recoveryLeft}</strong> unused recovery code{recoveryLeft === 1 ? "" : "s"}.{recoveryLeft <= 2 ? " Make new ones soon." : ""}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="h-9 rounded-md border border-line px-4 text-xs font-semibold text-ink hover:border-orange hover:text-orange" onClick={() => setPanel(panel === "codes" ? "" : "codes")}>
          Make new recovery codes
        </button>
        <button type="button" className="h-9 rounded-md border border-line px-4 text-xs font-semibold text-ink hover:border-danger hover:text-danger" onClick={() => setPanel(panel === "off" ? "" : "off")}>
          Turn off
        </button>
      </div>
      {panel === "codes" &&
        (codes?.recoveryCodes ? (
          <RecoveryCodes codes={codes.recoveryCodes} />
        ) : (
          <form onSubmit={onCodes} className="flex flex-col gap-4">
            <Notice state={codes} />
            {codeInput}
            <Button type="submit" disabled={makingCodes} className="w-fit hover:scale-100">
              {makingCodes ? "Checking…" : "Make new codes"}
            </Button>
          </form>
        ))}
      {panel === "off" && (
        <form onSubmit={onOff} className="flex flex-col gap-4">
          <Notice state={off} />
          <p className="m-0 text-xs leading-relaxed text-muted">Without two-step login, anyone who learns your password can get into your account.</p>
          {codeInput}
          <Button type="submit" disabled={turningOff} variant="outline" className="w-fit hover:scale-100">
            {turningOff ? "Checking…" : "Turn off two-step login"}
          </Button>
        </form>
      )}
    </div>
  );
}

/** Settings → Two-step login. The server re-checks everything. */
export function TwoStepCard({ on, recoveryLeft }: { on: boolean; recoveryLeft: number }) {
  const [fresh, setFresh] = useState<string[] | null>(null);
  const router = useRouter();
  if (fresh)
    return (
      <div className="flex max-w-md flex-col gap-4">
        <p role="status" className="m-0 rounded-lg border border-success/30 bg-success-tint px-4 py-3 text-sm text-success">
          Two-step login is on. From now on, signing in needs your password and a code from your app.
        </p>
        <RecoveryCodes codes={fresh} />
        <Button
          className="w-fit hover:scale-100"
          onClick={() => {
            setFresh(null);
            router.refresh();
          }}
        >
          I&apos;ve saved my codes
        </Button>
      </div>
    );
  return on ? <Manage recoveryLeft={recoveryLeft} /> : <TurnOn onCodes={setFresh} />;
}
