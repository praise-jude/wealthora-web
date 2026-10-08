"use client";

import { useEffect } from "react";

/** Closes the header's ☰ menu (a <details> with data-menu) when a link in it is chosen, on a tap outside it, or on Escape. */
export function MenuCloser() {
  useEffect(() => {
    const close = (except?: Element | null) =>
      document.querySelectorAll<HTMLDetailsElement>("details[data-menu][open]").forEach((d) => {
        if (d !== except) d.open = false;
      });
    const onClick = (e: MouseEvent) => {
      const t = e.target as Element | null;
      const menu = t?.closest("details[data-menu]");
      if (!menu) return close();
      if (t?.closest("a")) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return null;
}
