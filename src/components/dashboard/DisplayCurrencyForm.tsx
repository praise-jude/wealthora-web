"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { setDisplayCurrency } from "@/app/actions/display";
import { DISPLAY_CURRENCIES } from "@/lib/countries";

/** Pick the currency shown beside amounts. "Automatic" follows the country you are in. */
export function DisplayCurrencyForm({ current, detected }: { current: string; detected: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState(current);
  const [msg, setMsg] = useState("");
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-4">
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Show amounts in
        <select
          value={value}
          onChange={async (e) => {
            setValue(e.target.value);
            const r = await setDisplayCurrency(e.target.value);
            setMsg(r.ok ? "Saved." : "Couldn't save that choice.");
            router.refresh();
          }}
          className="h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none"
        >
          <option value="auto">Automatic{detected ? ` (${detected})` : ""}</option>
          {DISPLAY_CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <span className="text-xs font-normal text-muted">Amounts are still charged in the currency on the price. Yours is shown beside it as an approximate guide.</span>
      </label>
      {msg && (
        <p role="status" className="m-0 text-xs text-success">
          {msg}
        </p>
      )}
    </div>
  );
}
