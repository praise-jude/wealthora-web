"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

function greetingFor(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** Uses the viewer's local time; renders a neutral greeting on the server. */
export function Greeting() {
  const text = useSyncExternalStore(
    subscribe,
    () => greetingFor(new Date().getHours()),
    () => "Welcome back",
  );
  return <span className="text-[13px] text-muted">{text}</span>;
}
