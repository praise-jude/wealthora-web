"use client";

import { useEffect } from "react";

/** Tells the server about a new browser session (once), so the owner can be alerted. Sends only the page and referrer. */
export function VisitBeacon() {
  useEffect(() => {
    try {
      if (sessionStorage.getItem("wl-visit")) return;
      sessionStorage.setItem("wl-visit", "1");
    } catch {
      return;
    }
    fetch("/api/visit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: location.pathname + location.search.slice(0, 40), referrer: document.referrer }),
      keepalive: true,
    }).catch(() => {});
  }, []);
  return null;
}
