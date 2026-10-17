"use client";

import { useEffect } from "react";

/** A random id this browser keeps, so visitors can be counted without IP addresses or tracking cookies. */
function visitorId(): string | null {
  try {
    let id = localStorage.getItem("wl-dev");
    if (!id) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem("wl-dev", id);
    }
    return id;
  } catch {
    return null;
  }
}
const ping = (body: Record<string, unknown>) =>
  fetch("/api/visit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => {});

/**
 * Counts a visit once per browser session (page, referring site, and whether it was opened as the installed app), and an app
 * install once per device: when the browser reports the install, or the first time the site opens as an app.
 */
export function VisitBeacon() {
  useEffect(() => {
    // Widgets shown inside other websites are not visits to this site.
    if (location.pathname.startsWith("/embed/")) return;
    const id = visitorId();
    const app = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true || document.referrer.startsWith("android-app://");
    try {
      if (!sessionStorage.getItem("wl-visit")) {
        sessionStorage.setItem("wl-visit", "1");
        void ping({ path: location.pathname + location.search.slice(0, 40), referrer: document.referrer, visitor: id, app });
      }
      if (app && id && !localStorage.getItem("wl-installed")) {
        localStorage.setItem("wl-installed", "1");
        void ping({ install: "opened", visitor: id });
      }
    } catch {
      // private mode or storage blocked: nothing to count
    }
    const onInstalled = () => {
      try {
        localStorage.setItem("wl-installed", "1");
      } catch {}
      void ping({ install: "prompt", visitor: id });
    };
    window.addEventListener("appinstalled", onInstalled);
    // "Still here" heartbeat for Admin → Online now: about once a minute, only while the page is on screen (the Admin Centre
    // itself doesn't count). Website or app comes from how the page was opened.
    const beat = () => {
      if (!id || document.visibilityState !== "visible" || location.pathname.startsWith("/admin")) return;
      fetch("/api/presence", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visitor: id, app, path: location.pathname }), keepalive: true }).catch(() => {});
    };
    beat();
    const timer = window.setInterval(beat, 60_000);
    document.addEventListener("visibilitychange", beat);
    return () => {
      window.removeEventListener("appinstalled", onInstalled);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", beat);
    };
  }, []);
  return null;
}
