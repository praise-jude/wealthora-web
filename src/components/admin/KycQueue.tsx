"use client";

import { useState, type ComponentProps } from "react";
import { KycReviewRow } from "./KycReviewRow";

type Submission = ComponentProps<typeof KycReviewRow>["submission"];

/** Keeps rows reviewed in this session visible (showing "· logged") after the server list refreshes. */
export function KycQueue({ rows }: { rows: Submission[] }) {
  const [shown] = useState(rows);
  const display = [...shown, ...rows.filter((r) => !shown.some((s) => s.id === r.id))];
  return (
    <ul className="m-0 list-none p-0">
      {display.map((r) => (
        <KycReviewRow key={r.id} submission={r} />
      ))}
    </ul>
  );
}
