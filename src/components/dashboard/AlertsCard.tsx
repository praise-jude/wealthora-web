"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { saveAlertPrefs, subscribePush, unsubscribePush, type AlertsState } from "@/app/actions/alerts";
import { Button } from "@/components/ui/Button";
import { useFormAction } from "@/lib/useFormAction";

/** The public key as the bytes the browser wants. */
export function keyBytes(base64url: string): ArrayBuffer {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const buffer = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) view[i] = raw.charCodeAt(i);
  return buffer;
}
export const b64url = (buf: ArrayBuffer | null) => (buf ? btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "");

type PushState = "checking" | "unsupported" | "blocked" | "off" | "on";

function PushSwitch({ pushKey }: { pushKey: string | null }) {
  const [state, setState] = useState<PushState>("checking");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<AlertsState>(undefined);

  useEffect(() => {
    let cancelled = false;
    async function check() {
      if (!pushKey || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported" as const;
      if (Notification.permission === "denied") return "blocked" as const;
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      return sub ? ("on" as const) : ("off" as const);
    }
    check()
      .catch(() => "unsupported" as const)
      .then((s) => {
        if (!cancelled) setState(s);
      });
    return () => {
      cancelled = true;
    };
  }, [pushKey]);

  async function turnOn() {
    if (!pushKey) return;
    setBusy(true);
    setNote(undefined);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(pushKey) }));
      const r = await subscribePush({ endpoint: sub.endpoint, p256dh: b64url(sub.getKey("p256dh")), auth: b64url(sub.getKey("auth")) });
      setNote(r);
      if (r?.error) await sub.unsubscribe().catch(() => {});
      setState(r?.error ? "off" : "on");
    } catch {
      setNote({ error: "Couldn't switch push alerts on in this browser. On an iPhone, first add this site to your Home Screen, then open it from there." });
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setNote(undefined);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        setNote(await unsubscribePush(sub.endpoint));
        await sub.unsubscribe();
      }
      setState("off");
    } catch {
      setNote({ error: "Couldn't switch push alerts off. Try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-2.5 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold">Push alerts on this device</span>
          <span className="text-xs leading-relaxed text-muted">
            {state === "unsupported"
              ? "This browser can't show push alerts. On an iPhone, add this site to your Home Screen and open it from there."
              : state === "blocked"
                ? "Notifications from this site are blocked in your browser settings. Allow them there, then come back."
                : "A notification on your phone or computer, even when the site is closed. Switch it on separately on each device."}
          </span>
        </div>
        {(state === "off" || state === "on") && (
          <Button size="sm" variant={state === "on" ? "outline" : "primary"} disabled={busy} className="hover:scale-100" onClick={state === "on" ? turnOff : turnOn}>
            {busy ? "Working…" : state === "on" ? "Turn off" : "Turn on"}
          </Button>
        )}
      </div>
      {note?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {note.error}
        </p>
      )}
      {note?.success && (
        <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
          {note.success}
        </p>
      )}
    </div>
  );
}

/** Settings → Alerts: email and SMS choices saved on the account, push switched on per device. */
export function AlertsCard({ email, sms, whatsapp = false, tips = false, emailReady, smsReady, whatsappReady = false, hasPhone, pushKey }: {
  email: boolean; sms: boolean; whatsapp?: boolean; tips?: boolean; emailReady: boolean; smsReady: boolean; whatsappReady?: boolean; hasPhone: boolean; pushKey: string | null;
}) {
  const [state, onSubmit, pending] = useFormAction<AlertsState>(saveAlertPrefs);
  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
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
        <label className="flex items-start gap-3 rounded-lg bg-orange-tint p-3 text-sm">
          <input type="checkbox" name="tips" defaultChecked={tips} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Daily AI Tips</strong>
            <span className="block text-xs text-muted">Today&apos;s free tips every morning, as a phone alert (switch push alerts on below) and by email. Free; untick any time.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="email" defaultChecked={email} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>Email alerts</strong>
            <span className="block text-xs text-muted">{emailReady ? "Sent to the email address on your account." : "Email alerts aren't switched on for the site yet. Your choice is saved for when they are."}</span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="sms" defaultChecked={sms} disabled={!hasPhone} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>SMS alerts</strong>
            <span className="block text-xs text-muted">
              {!hasPhone ? (
                <>
                  Add your phone number on your <Link href="/dashboard/profile">Profile</Link> first.
                </>
              ) : smsReady ? (
                "Sent as a text message to the phone number on your account."
              ) : (
                "SMS alerts aren't switched on for the site yet. Your choice is saved for when they are."
              )}
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="whatsapp" defaultChecked={whatsapp} disabled={!hasPhone} className="mt-1 size-4 accent-orange" />
          <span>
            <strong>WhatsApp alerts</strong>
            <span className="block text-xs text-muted">
              {!hasPhone ? "Add your phone number on your Profile first." : whatsappReady ? "Sent on WhatsApp to the phone number on your account." : "WhatsApp alerts aren't switched on for the site yet. Your choice is saved for when they are."}
            </span>
          </span>
        </label>
        <Button type="submit" size="sm" disabled={pending} className="w-fit hover:scale-100">
          {pending ? "Saving…" : "Save"}
        </Button>
      </form>
      <PushSwitch pushKey={pushKey} />
    </div>
  );
}
