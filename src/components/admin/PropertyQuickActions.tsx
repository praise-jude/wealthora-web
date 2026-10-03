"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { quickSetProperty } from "@/app/actions/properties";

const btn = "h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink hover:border-orange hover:text-orange disabled:opacity-60";

/** Publish / hide / feature in one click. Each is audit-logged on the server. */
export function PropertyQuickActions({ id, status, featured }: { id: string; status: string; featured: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(change: "publish" | "hide" | "feature" | "unfeature") {
    setBusy(true);
    setError("");
    const r = await quickSetProperty(id, change);
    setBusy(false);
    if (r?.error) setError(r.error);
    else router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "draft" ? (
        <button type="button" disabled={busy} className={btn} onClick={() => run("publish")}>
          Publish
        </button>
      ) : (
        <>
          <button type="button" disabled={busy} className={btn} onClick={() => run(featured ? "unfeature" : "feature")}>
            {featured ? "Unfeature" : "Feature"}
          </button>
          <button type="button" disabled={busy} className={btn} onClick={() => run("hide")}>
            Hide
          </button>
        </>
      )}
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </div>
  );
}
