"use client";

import { useState } from "react";
import { FaBuildingColumns, FaCoins } from "react-icons/fa6";
import { cn } from "@/components/ui/cn";
import { currencyName, isBankCurrency } from "@/lib/currency";
import type { MyBankDeposit, MyCryptoDeposit } from "@/lib/types";
import { BankDeposit } from "./BankDeposit";
import { CryptoDeposit, type DepositAsset } from "./CryptoDeposit";

/** Pick how to pay: any currency with a bank account (NGN, USD, GBP, EUR) or crypto. */
export function DepositTabs({
  currencies,
  assets,
  bankDeposits,
  cryptoDeposits,
  memo,
}: {
  currencies: string[];
  assets: DepositAsset[];
  bankDeposits: MyBankDeposit[];
  cryptoDeposits: MyCryptoDeposit[];
  memo: string;
}) {
  const methods = [...currencies.map((c) => ({ id: c, label: isBankCurrency(c) ? `${currencyName[c]} (${c})` : c, kind: "bank" as const })), ...(assets.length ? [{ id: "CRYPTO", label: "Crypto", kind: "crypto" as const }] : [])];
  const [selected, setSelected] = useState(methods[0]?.id ?? "");
  const current = methods.find((m) => m.id === selected) ?? methods[0];

  if (!current) return <p className="m-0 rounded-lg border border-peach bg-orange-tint px-4 py-3 text-sm text-body">Deposits are temporarily unavailable. Please contact support.</p>;

  return (
    <div className="flex flex-col gap-5">
      <div role="radiogroup" aria-label="How do you want to pay?" className="flex flex-wrap gap-2">
        {methods.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={m.id === current.id}
            onClick={() => setSelected(m.id)}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors",
              m.id === current.id ? "border-orange bg-orange-tint text-ink" : "border-line bg-card text-muted hover:text-ink",
            )}
          >
            {m.kind === "bank" ? <FaBuildingColumns aria-hidden /> : <FaCoins aria-hidden />}
            {m.label}
            {m.kind === "bank" && <span className="font-normal text-muted">· bank transfer</span>}
          </button>
        ))}
      </div>
      {current.kind === "bank" ? <BankDeposit key={current.id} currency={current.id} deposits={bankDeposits} /> : <CryptoDeposit assets={assets} deposits={cryptoDeposits} memo={memo} />}
    </div>
  );
}
