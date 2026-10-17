"use client";

import { useState } from "react";
import { FaBuildingColumns, FaCoins, FaCreditCard } from "react-icons/fa6";
import { cn } from "@/components/ui/cn";
import { currencyName, isBankCurrency } from "@/lib/currency";
import type { MyBankDeposit, MyCryptoDeposit } from "@/lib/types";
import { BankDeposit } from "./BankDeposit";
import type { CryptoAssetMeta } from "@/lib/crypto";
import type { CardPaymentView } from "@/server/queries/cards";
import { CardDeposit } from "./CardDeposit";
import { CryptoDeposit } from "./CryptoDeposit";
import type { LocalInfo } from "./CardDeposit";

/** Pick how to pay: any currency with a bank account (NGN, USD, GBP, EUR) or crypto. */
export function DepositTabs({
  currencies,
  assets,
  bankDeposits,
  cryptoDeposits,
  memo,
  cardEnabled,
  gateways,
  local,
  cardPayments,
  returnRef,
}: {
  currencies: string[];
  assets: CryptoAssetMeta[];
  bankDeposits: MyBankDeposit[];
  cryptoDeposits: MyCryptoDeposit[];
  memo: string;
  cardEnabled: boolean;
  gateways: { id: string; name: string }[];
  /** Set for members in Ghana / Kenya: they pay in their own money by mobile money, and the naira bank accounts aren't offered. */
  local?: LocalInfo | null;
  cardPayments: CardPaymentView[];
  returnRef?: string;
}) {
  const methods = [
    // Always listed, so members know card payment is coming; it stays switched off until a payment gateway is connected.
    { id: "CARD", label: local ? `Pay in ${local.currency}` : "Pay online", kind: "card" as const },
    ...(local ? [] : currencies).map((c) => ({ id: c, label: isBankCurrency(c) ? `${currencyName[c]} (${c})` : c, kind: "bank" as const })), ...(assets.length ? [{ id: "CRYPTO", label: "Crypto", kind: "crypto" as const }] : []),
  ];
  const firstUsable = methods.find((m) => m.id !== "CARD" || cardEnabled)?.id ?? "";
  const [selected, setSelected] = useState(returnRef && cardEnabled ? "CARD" : firstUsable);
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
            {m.kind === "bank" ? <FaBuildingColumns aria-hidden /> : m.kind === "card" ? <FaCreditCard aria-hidden /> : <FaCoins aria-hidden />}
            {m.label}
            {m.kind === "bank" && <span className="font-normal text-muted">· bank transfer</span>}
            {m.kind === "card" && <span className="font-normal text-muted">{!cardEnabled ? "· not available yet" : local ? `· ${local.momo.join(", ")}, card` : "· card, transfer, USSD"}</span>}
          </button>
        ))}
      </div>
      {current.kind === "bank" ? (
        <BankDeposit key={current.id} currency={current.id} deposits={bankDeposits} />
      ) : current.kind === "card" ? (
        cardEnabled ? (
          <CardDeposit payments={cardPayments} gateways={gateways} local={local} returnRef={returnRef} />
        ) : (
          <div role="status" className="flex flex-col gap-2 rounded-lg border border-peach bg-orange-tint px-5 py-4 text-sm text-body" data-testid="card-unavailable">
            <strong className="text-ink">Online card payment is not available yet</strong>
            <span>It is pending activation and will switch on here as soon as it is ready. Until then, you can pay by bank transfer or crypto using the options above.</span>
          </div>
        )
      ) : (
        <CryptoDeposit assets={assets} deposits={cryptoDeposits} memo={memo} />
      )}
    </div>
  );
}
