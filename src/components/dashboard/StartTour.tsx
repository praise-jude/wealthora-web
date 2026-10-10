"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { FaBullhorn, FaMobileScreen, FaRankingStar, FaShieldHalved, FaWallet, FaWandMagicSparkles, FaXmark } from "react-icons/fa6";

const KEY = "wl-tour-done";
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const read = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return true;
  }
};
const dismiss = () => {
  try {
    localStorage.setItem(KEY, "1");
  } catch {}
  listeners.forEach((l) => l());
};

const STEPS = [
  { href: "/tips", icon: <FaWandMagicSparkles />, title: "Free AI Tips", body: "Today's best picks with their real chances, every morning." },
  { href: "/dashboard/battle", icon: <FaRankingStar />, title: "Tipster Battle", body: "Free picks each day; top tipster wins airtime weekly." },
  { href: "/dashboard/wallet", icon: <FaWallet />, title: "Your wallet", body: "Add money, see every transaction, withdraw to your bank." },
  { href: "/app", icon: <FaMobileScreen />, title: "Get the app", body: "Install Wealthora on your phone in 1 minute." },
  { href: "/dashboard/ambassador", icon: <FaBullhorn />, title: "Invite friends", body: "Share your link, earn points and monthly prizes." },
  { href: "/dashboard/limits", icon: <FaShieldHalved />, title: "Play safe", body: "Set limits or take a break any time. 18+ only." },
];

/** "Start here": the six things to try first, shown on the dashboard until the member taps "Got it" (remembered on this device). */
export function StartTour({ name }: { name: string }) {
  const done = useSyncExternalStore(subscribe, read, () => true);
  if (done) return null;
  return (
    <section aria-label="Start here" className="relative flex flex-col gap-4 rounded-2xl border border-orange bg-card p-5">
      <button type="button" onClick={dismiss} aria-label="Close" className="absolute right-3 top-3 rounded-full p-2 text-muted hover:text-ink">
        <FaXmark aria-hidden />
      </button>
      <div className="flex flex-col gap-1 pr-8">
        <span className="text-xs font-bold uppercase tracking-wide text-orange">Start here</span>
        <h2 className="m-0 text-xl font-extrabold">Welcome to Wealthora, {name}! 👋</h2>
        <p className="m-0 text-sm text-body">Here&apos;s what to try first. Tap any card.</p>
      </div>
      <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-2 p-0">
        {STEPS.map((s, i) => (
          <li key={s.href}>
            <Link href={s.href} prefetch={false} className="flex h-full gap-3 rounded-xl bg-field p-3 text-ink no-underline hover:ring-1 hover:ring-orange">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-orange text-white">
                {s.icon}
              </span>
              <span className="flex flex-col">
                <strong className="text-sm">
                  {i + 1}. {s.title}
                </strong>
                <span className="text-xs text-muted">{s.body}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <button type="button" onClick={dismiss} className="h-10 w-fit rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue">
        Got it
      </button>
    </section>
  );
}
