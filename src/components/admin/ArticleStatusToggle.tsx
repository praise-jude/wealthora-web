"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { setArticleStatus } from "@/app/actions/articles";

export function ArticleStatusToggle({ id, status }: { id: string; status: "draft" | "published" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const next = status === "published" ? "draft" : "published";
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const fd = new FormData();
          fd.set("id", id);
          fd.set("status", next);
          await setArticleStatus(fd);
          router.refresh();
        } finally {
          setBusy(false);
        }
      }}
      className="h-8 rounded-md border border-line bg-card px-3 text-xs font-semibold text-ink hover:border-orange hover:text-orange disabled:opacity-60"
    >
      {busy ? "…" : next === "published" ? "Publish" : "Unpublish"}
    </button>
  );
}
