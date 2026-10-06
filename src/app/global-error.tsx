"use client";

import { useEffect } from "react";

/** Last-resort boundary for errors in the root layout. Must render its own <html>/<body>. */
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#000", color: "#fff", minHeight: "100vh", display: "grid", placeItems: "center", textAlign: "center", padding: 20 }}>
        <div style={{ maxWidth: 420, display: "flex", flexDirection: "column", gap: 16, alignItems: "center" }}>
          <h1 style={{ margin: 0, fontSize: 28 }}>Wealthora Bet is temporarily unavailable</h1>
          <p style={{ margin: 0, color: "#D1D5DB", lineHeight: 1.65 }}>Your funds and balances are not affected. Please try again in a moment.</p>
          <button
            type="button"
            onClick={() => retry()}
            style={{ height: 48, padding: "0 28px", border: "none", borderRadius: 9999, background: "#FF9300", color: "#fff", fontWeight: 700, fontSize: 16, cursor: "pointer" }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
