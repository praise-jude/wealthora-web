"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FaArrowUpRightFromSquare, FaCheck, FaCircleExclamation, FaCopy } from "react-icons/fa6";
import { getMyCryptoWallet, submitCryptoDeposit, type DepositClaimState } from "@/app/actions/deposits";
import { coinOf, useRates } from "@/lib/useRates";
import { fieldClass } from "@/components/landing/AuthForm";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { cn } from "@/components/ui/cn";
import { NEEDS_MEMO, NO_MARKET_RATE, type CryptoAssetMeta } from "@/lib/crypto";
import { formatMoney } from "@/lib/format";
import { useFormAction } from "@/lib/useFormAction";
import type { DepositStatus, MyCryptoDeposit, MyCryptoWallet } from "@/lib/types";

/** Kept for the wallet page: coin metadata (addresses are per-member and loaded on demand). */
export type DepositAsset = CryptoAssetMeta;

const statusTone: Record<DepositStatus, [Tone, string]> = {
  pending_review: ["warning", "Under review"],
  awaiting_second_approval: ["info", "Under review"],
  credited: ["success", "Credited"],
  rejected: ["danger", "Not credited"],
};

function CopyAddress({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
        } catch {
          /* clipboard blocked: the address is selectable text */
        }
      }}
      className="inline-flex h-9 flex-none items-center gap-2 rounded-full bg-orange px-4 text-[13px] font-bold text-white transition-colors duration-300 hover:bg-blue"
    >
      {copied ? <FaCheck aria-hidden /> : <FaCopy aria-hidden />}
      {copied ? "Copied" : "Copy"}
      <span className="sr-only" aria-live="polite">
        {copied ? "Address copied" : ""}
      </span>
    </button>
  );
}

export function CryptoDeposit({ assets, deposits, memo }: { assets: CryptoAssetMeta[]; deposits: MyCryptoDeposit[]; memo: string }) {
  const [selected, setSelected] = useState(assets[0]?.id ?? "");
  const [wallet, setWallet] = useState<{ asset: string; data: MyCryptoWallet | null } | undefined>(undefined);
  const [state, onSubmit, pending] = useFormAction<DepositClaimState>(submitCryptoDeposit);
  const formRef = useRef<HTMLFormElement>(null);
  const { rates, loading: ratesLoading } = useRates();
  const [typed, setTyped] = useState("");
  const [nairaWanted, setNairaWanted] = useState("");
  const router = useRouter();
  const asset = assets.find((a) => a.id === selected) ?? assets[0];

  // Load this member's own paired address (and QR) for the chosen coin.
  useEffect(() => {
    if (!asset) return;
    let live = true;
    getMyCryptoWallet(asset.id)
      .then((d) => live && setWallet({ asset: asset.id, data: d }))
      .catch(() => live && setWallet({ asset: asset.id, data: null }));
    return () => {
      live = false;
    };
  }, [asset]);

  useEffect(() => {
    if (state?.success) {
      formRef.current?.reset();
      router.refresh();
    }
  }, [state, router]);

  if (!asset) return <p className="m-0 rounded-lg border border-peach bg-orange-tint px-4 py-3 text-sm text-body">Crypto deposits are temporarily unavailable. Please contact support.</p>;

  const mine = wallet && wallet.asset === asset.id ? wallet.data : undefined;
  const loading = !wallet || wallet.asset !== asset.id;

  return (
    <div className="flex flex-col gap-5">
      <div role="radiogroup" aria-label="Coin" className="flex flex-wrap gap-2">
        {assets.map((a) => (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={a.id === asset.id}
            onClick={() => setSelected(a.id)}
            className={cn(
              "min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors",
              a.id === asset.id ? "border-orange bg-orange-tint text-ink" : "border-line bg-card text-muted hover:text-ink",
            )}
          >
            {a.symbol} <span className="font-normal text-muted">· {a.network.replace(" network", "").replace(" mainnet", "")}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <Skeleton className="h-44" />
      ) : mine === null ? (
        <p className="m-0 rounded-lg border border-peach bg-orange-tint px-4 py-3 text-sm text-body">{asset.name} deposits aren&apos;t available right now. Please choose another coin or contact support.</p>
      ) : mine ? (
        <div className="grid grid-cols-[auto_1fr] items-start gap-5 max-sm:grid-cols-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mine.qr} alt={`QR code for your ${asset.name} deposit address`} width={168} height={168} className="rounded-lg border border-line bg-white p-2" />
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted">
                Your personal {asset.name} ({asset.network}) deposit address
              </span>
              <code className="break-all rounded-lg border border-line bg-field px-3 py-2.5 font-mono text-[13px] leading-relaxed text-ink">{mine.address}</code>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <CopyAddress value={mine.address} />
            </div>
            {NEEDS_MEMO.includes(asset.id) && (
              <p className="m-0 rounded-md border border-line bg-field px-3 py-2 text-xs leading-relaxed text-body">
                Add this memo / comment to your transfer so we can match it to you: <strong className="font-mono text-ink">{memo}</strong>
              </p>
            )}
            <p className="m-0 flex items-start gap-2 rounded-md bg-orange-tint px-3 py-2 text-xs leading-relaxed text-warning">
              <FaCircleExclamation className="mt-0.5 flex-none" aria-hidden />
              {asset.warning}
            </p>
          </div>
        </div>
      ) : null}

      <form ref={formRef} onReset={() => setTyped("")} onSubmit={onSubmit} className="flex flex-col gap-3.5 border-t border-line pt-5">
        <h3 className="m-0 text-base font-bold">After you&apos;ve sent it</h3>
        <p className="m-0 text-sm leading-relaxed text-body">
          Tell us about your transfer. Our team verifies it on the blockchain, then credits your Funding wallet in naira at the day&apos;s rate. Nothing is credited until it is verified, and your account must be KYC-verified.
        </p>
        {state?.error && (
          <p role="alert" className="m-0 rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm text-danger">
            {state.error}
          </p>
        )}
        {state?.success && (
          <p role="status" className="m-0 rounded-lg border border-success/30 bg-success-tint px-4 py-3 text-sm text-success">
            {state.success}
          </p>
        )}
        <input type="hidden" name="asset" value={asset.id} />
        <RateBox noRate={NO_MARKET_RATE.includes(asset.id)} coin={coinOf(asset.id)} symbol={asset.symbol} rates={rates} loading={ratesLoading} typed={typed} nairaWanted={nairaWanted} setNairaWanted={setNairaWanted} />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-3.5">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Amount sent ({asset.symbol})
            <input name="amount" inputMode="decimal" required className={fieldClass} placeholder="0.015" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Wallet you sent from
            <input name="fromAddress" required minLength={20} maxLength={100} className={fieldClass} autoComplete="off" placeholder="Your own wallet address" />
          </label>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Transaction hash
          <input name="txHash" required minLength={16} maxLength={128} className={fieldClass} autoComplete="off" placeholder={asset.hashExample} />
        </label>
        <Button type="submit" disabled={pending} className="w-fit hover:scale-100">
          {pending ? "Submitting…" : "I’ve sent it"}
        </Button>
      </form>

      {deposits.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-line pt-5">
          <h3 className="m-0 mb-1 text-base font-bold">Your crypto deposits</h3>
          <ul className="m-0 list-none p-0">
            {deposits.map((d) => {
              const [tone, label] = statusTone[d.status];
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft py-2.5 text-sm">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">
                      {d.amountText} {d.assetLabel}
                    </span>
                    <span className="text-xs text-muted">
                      <a href={d.explorerUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono">
                        {d.txHash.slice(0, 10)}…{d.txHash.slice(-6)}
                        <FaArrowUpRightFromSquare className="text-[10px]" aria-hidden />
                      </a>{" "}
                      · {d.createdAt}
                      {d.status === "rejected" && d.reason ? ` · ${d.reason}` : ""}
                    </span>
                  </div>
                  {d.credited != null && <span className="font-bold text-success">+{formatMoney(d.credited)}</span>}
                  <StatusBadge tone={tone}>{label}</StatusBadge>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function RateBox({ noRate, coin, symbol, rates, loading, typed, nairaWanted, setNairaWanted }: { noRate: boolean; coin: "BTC" | "ETH" | "USDT"; symbol: string; rates: ReturnType<typeof useRates>["rates"]; loading: boolean; typed: string; nairaWanted: string; setNairaWanted: (v: string) => void }) {
  if (noRate) return <p className="m-0 rounded-lg bg-field px-4 py-3 text-sm text-muted">{symbol} has no open-market naira price. Our team sets the naira value of your deposit when it is verified, so it can differ from what you expect.</p>;
  if (loading) return <p className="m-0 rounded-lg bg-field px-4 py-3 text-sm text-muted">Loading today&apos;s rate…</p>;
  if (!rates) return <p className="m-0 rounded-lg bg-field px-4 py-3 text-sm text-muted">The live naira rate isn&apos;t available right now. The amount credited is based on the rate when your deposit is verified.</p>;
  const rate = rates[coin];
  const coins = Number(typed.replace(/,/g, ""));
  const naira = Number(nairaWanted.replace(/,/g, ""));
  const time = new Date(rates.updatedAt).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line bg-field px-4 py-3.5 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-bold">
          1 {symbol} ≈ {formatMoney(rate)}
        </span>
        <span className="text-xs text-muted">Indicative rate, updated {time}</span>
      </div>
      {coins > 0 && (
        <p className="m-0 font-semibold text-success" data-testid="naira-estimate">
          {typed} {symbol} ≈ {formatMoney(coins * rate)}
        </p>
      )}
      <label className="flex flex-wrap items-center gap-2 text-xs text-muted">
        Want to deposit a naira amount? Enter it here:
        <input inputMode="decimal" value={nairaWanted} onChange={(e) => setNairaWanted(e.target.value)} placeholder="₦100,000" aria-label="Naira amount to convert" className="h-9 w-36 rounded-lg border border-line bg-card px-2.5 text-sm text-ink focus:border-orange focus:outline-none" />
        {naira > 0 && (
          <span className="font-semibold text-ink" data-testid="coin-needed">
            ≈ {(naira / rate).toFixed(coin === "USDT" ? 2 : 6)} {symbol}
          </span>
        )}
      </label>
      <p className="m-0 text-xs leading-relaxed text-muted">This is only an estimate. Your Funding wallet is credited the naira value of the coins at the rate when our team verifies your deposit, so the final amount can differ slightly.</p>
    </div>
  );
}
