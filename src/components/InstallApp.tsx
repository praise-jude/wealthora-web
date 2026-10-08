"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { FaDownload, FaXmark } from "react-icons/fa6";
import { cn } from "@/components/ui/cn";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// The browser offers installing only once per page load, early on, so the offer is kept here for any button to use.
let deferred: PromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Mounted once in the root layout: registers the service worker (needed to install the app) and keeps the install offer. */
export function AppSetup() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onPrompt = (e: Event) => {
      e.preventDefault();
      deferred = e as PromptEvent;
      notify();
    };
    const onInstalled = () => {
      deferred = null;
      notify();
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}

type Mode = "none" | "prompt" | "ios";
function currentMode(): Mode {
  if (typeof window === "undefined") return "none";
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (standalone) return "none";
  if (deferred) return "prompt";
  // iPhone and iPad have no install offer: people add it from Safari's Share menu.
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) return "ios";
  return "none";
}

/**
 * "Install the app" for Android and desktop Chrome/Edge (one tap), or Share → Add to Home Screen steps on iPhone.
 * Shows nothing when the app is already installed or the browser can't install it.
 */
export function InstallApp({ variant = "card", className }: { variant?: "card" | "dark"; className?: string }) {
  const mode = useSyncExternalStore(subscribe, currentMode, () => "none" as Mode);
  const [hidden, setHidden] = useState(false);
  const [steps, setSteps] = useState(false);
  if (mode === "none" || hidden) return null;

  async function install() {
    if (mode === "ios") return setSteps(true);
    const e = deferred;
    if (!e) return;
    await e.prompt();
    await e.userChoice.catch(() => null);
    deferred = null;
    notify();
  }

  const dark = variant === "dark";
  return (
    <div className={cn("flex flex-col gap-3 rounded-xl border p-4", dark ? "border-white/15 bg-white/5 text-white" : "border-line bg-card", className)}>
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/icon-192.png?v=2" alt="" className="size-11 flex-none rounded-xl" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-bold">Get the Wealthora Bet app</span>
          <span className={cn("text-sm", dark ? "text-gray-300" : "text-body")}>Opens from your home screen like any app, with alerts for your bets. No app store needed.</span>
        </div>
        <button type="button" aria-label="Not now" onClick={() => setHidden(true)} className={cn("grid size-7 flex-none place-items-center rounded", dark ? "text-gray-400 hover:text-white" : "text-muted hover:text-ink")}>
          <FaXmark aria-hidden />
        </button>
      </div>
      {steps ? (
        <ol className={cn("m-0 flex flex-col gap-1 pl-5 text-sm", dark ? "text-gray-200" : "text-body")}>
          <li>
            Open this page in <strong>Safari</strong>.
          </li>
          <li>
            Tap the <strong>Share</strong> button (the square with an arrow).
          </li>
          <li>
            Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
          </li>
        </ol>
      ) : (
        <button type="button" onClick={install} className="inline-flex h-11 w-fit items-center gap-2 rounded-full bg-orange px-6 text-sm font-bold text-white hover:bg-blue">
          <FaDownload aria-hidden />
          Install the app
        </button>
      )}
    </div>
  );
}
