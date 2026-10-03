import type { CurrencyCode } from "./format";
import type { Settings } from "./settings";

/** Naira per one major unit of the property's currency (1 for NGN). */
export function fxRate(currency: CurrencyCode, s: Pick<Settings, "fxUsd" | "fxGbp" | "fxEur">): number {
  return currency === "USD" ? s.fxUsd : currency === "GBP" ? s.fxGbp : currency === "EUR" ? s.fxEur : 1;
}

export type MarketProperty = {
  id: string;
  slug: string;
  name: string;
  location: string;
  type: string;
  status: string;
  currency: CurrencyCode;
  /** Major units of `currency`. */
  unitPrice: number;
  minimum: number;
  totalUnits: number;
  unitsLeft: number;
  fundedPct: number;
  periodMonths: number;
  targetPct: number;
  imageUrl?: string;
};

export type MyInvestment = {
  id: string;
  propertyName: string;
  propertySlug: string;
  location: string;
  units: number;
  /** Naira paid. */
  amount: number;
  /** Naira, current valuation. */
  value: number;
  status: string;
  periodMonths: number;
  date: string;
};
