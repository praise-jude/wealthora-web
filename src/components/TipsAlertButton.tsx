"use client";

import { useState } from "react";
import { FaBell } from "react-icons/fa6";
import { enableTipsAlerts, subscribePush } from "@/app/actions/alerts";
import { b64url, keyBytes } from "@/components/dashboard/AlertsCard";

/**
 * One tap on /tips for signed-in members who don't get the Daily AI Tips yet: ticks "Daily AI Tips" and, where the browser can,
 * switches phone alerts on too (so the morning alert arrives as a notification, not only by email).
 */
export function TipsAlertButton({ pushKey }: { pushKey: string | null }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ error?: string; success?: string } | null>(null);

  async function turnOn() {
    setBusy(true);
    setNote(null);
    const r = await enableTipsAlerts().catch(() => ({ error: "Couldn't save. Try again." }));
    let pushed = false;
    try {
      if (pushKey && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && Notification.permission !== "denied") {
        if ((await Notification.requestPermission()) === "granted") {
          const reg = await navigator.serviceWorker.register("/sw.js");
          await navigator.serviceWorker.ready;
          const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(pushKey) }));
          pushed = !(await subscribePush({ endpoint: sub.endpoint, p256dh: b64url(sub.getKey("p256dh")), auth: b64url(sub.getKey("auth")) }))?.error;
        }
      }
    } catch {
      // Push isn't available here (e.g. iPhone outside the Home Screen app): the email alert still works.
    }
    setNote(r?.error ? r : { success: pushed ? "Done! The tips will pop up on this phone every morning." : "Done! The tips will come to you every morning." });
    setBusy(false);
  }

  if (note?.success)
    return (
      <p role="status" className="m-0 rounded-lg bg-success-tint px-4 py-3 text-sm font-bold text-success">
        {note.success}
      </p>
    );
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-orange bg-orange-tint p-4">
      <FaBell aria-hidden className="shrink-0 text-xl text-orange" />
      <span className="min-w-0 flex-1 text-sm">
        <strong>Get today&apos;s tips every morning</strong>
        <span className="block text-body">A phone alert when the AI tips are ready. Free, and you can switch it off any time.</span>
      </span>
      <button type="button" disabled={busy} onClick={turnOn} className="h-10 rounded-lg bg-orange px-4 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {busy ? "Switching on…" : "Switch on"}
      </button>
      {note?.error && (
        <p role="alert" className="m-0 w-full text-sm text-danger">
          {note.error}
        </p>
      )}
    </div>
  );
}
