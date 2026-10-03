"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { addCryptoWallet, pairMemberCrypto, setCryptoWalletStatus, type WalletAdminState } from "@/app/actions/deposits";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { allAssetMeta, assetLabel } from "@/lib/crypto";
import { useFormAction } from "@/lib/useFormAction";
import type { CryptoPairingAdmin, CryptoWalletAdmin } from "@/lib/types";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";

function Msg({ state }: { state: WalletAdminState }) {
  return (
    <>
      {state?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
          {state.success}
        </p>
      )}
    </>
  );
}

function AddWalletForm() {
  const [state, onSubmit, pending] = useFormAction<WalletAdminState>(addCryptoWallet);
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.success) {
      formRef.current?.reset();
      router.refresh();
    }
  }, [state, router]);
  return (
    <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-3">
      <Msg state={state} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Coin and network
          <select name="asset" defaultValue="BTC" className={input}>
            {allAssetMeta().map((a) => (
              <option key={a.id} value={a.id}>
                {a.symbol} · {a.network}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold sm:col-span-2">
          Wallet address
          <input name="address" required maxLength={100} className={`${input} font-mono`} placeholder="Paste the address from your wallet" autoComplete="off" spellCheck={false} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Label (optional)
          <input name="label" maxLength={100} className={input} placeholder="e.g. Cold wallet 2" />
        </label>
      </div>
      <p className="m-0 text-xs leading-relaxed text-muted">The address is checked with the coin&apos;s built-in checksum, so typos and wrong-network addresses are rejected.</p>
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Checking…" : "Add wallet"}
      </button>
    </form>
  );
}

function PairForm({ wallets }: { wallets: CryptoWalletAdmin[] }) {
  const [state, onSubmit, pending] = useFormAction<WalletAdminState>(pairMemberCrypto);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  const active = wallets.filter((w) => w.status === "active");
  const [chosen, setChosen] = useState("");
  const picked = active.find((w) => w.id === chosen);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <Msg state={state} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Member email
          <input name="email" type="email" required className={input} placeholder="member@example.com" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Pay into
          <select name="walletId" required className={input} value={chosen} onChange={(e) => setChosen(e.target.value)}>
            <option value="" disabled>
              Choose a wallet
            </option>
            {active.map((w) => (
              <option key={w.id} value={w.id}>
                {assetLabel(w.asset)} · {w.address.slice(0, 8)}…{w.address.slice(-6)}
                {w.label ? ` (${w.label})` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      {picked && (
        <fieldset className="m-0 grid min-w-0 grid-cols-1 gap-3 rounded-lg border border-line p-4">
          <legend className="px-2 text-xs font-bold">Wallet the member will pay into</legend>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Coin and network
            <input readOnly value={assetLabel(picked.asset)} className="h-10 w-full rounded-lg border border-line bg-page px-3 text-sm font-semibold text-ink" />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Wallet address
            <input readOnly value={picked.address} className="h-10 w-full rounded-lg border border-line bg-page px-3 text-sm font-semibold text-ink font-mono" />
          </label>
          {picked.label && <p className="m-0 text-xs text-muted">Label: {picked.label}</p>}
        </fieldset>
      )}
      <button type="submit" disabled={pending || active.length === 0 || !picked} className="h-10 w-fit rounded-lg bg-blue px-5 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60">
        {pending ? "Pairing…" : "Pair member"}
      </button>
    </form>
  );
}

function StatusToggle({ wallet }: { wallet: CryptoWalletAdmin }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const next = wallet.status === "active" ? "disabled" : "active";
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const fd = new FormData();
          fd.set("id", wallet.id);
          fd.set("status", next);
          await setCryptoWalletStatus(fd);
          router.refresh();
        } finally {
          setBusy(false);
        }
      }}
      className="h-8 rounded-md border border-line bg-card px-3 text-xs font-semibold text-ink hover:border-orange hover:text-orange disabled:opacity-60"
    >
      {busy ? "…" : next === "disabled" ? "Disable" : "Enable"}
    </button>
  );
}

/** Company crypto wallets. Add them any time; each member is paired with one per coin automatically. */
export function CryptoWalletsAdmin({ wallets, pairings }: { wallets: CryptoWalletAdmin[]; pairings: CryptoPairingAdmin[] }) {
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Add a deposit wallet</CardTitle>
        <p className="m-0 text-xs leading-relaxed text-muted">
          Members choose a coin and are paired with one of your wallets automatically (the one with the fewest members, per coin), so every member has their own deposit address. Add as many as you like.
          Only add wallets you control.
        </p>
        <AddWalletForm />
      </Card>

      <Card className="flex flex-col gap-1.5 p-5">
        <CardTitle className="mb-2">Company wallets</CardTitle>
        {wallets.length === 0 ? (
          <p className="m-0 text-sm text-muted">No wallets yet. Members can&apos;t pay with crypto until you add one.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {wallets.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft py-3 text-[13px] first:border-t-0">
                <span className="grid h-8 min-w-12 flex-none place-items-center rounded-md bg-blue-tint px-2 text-xs font-bold text-blue dark:text-series-actual">{w.asset === "USDT_TON" ? "USDT" : w.asset}</span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="break-all font-mono text-xs font-semibold">{w.address}</span>
                  <span className="text-xs text-muted">
                    {assetLabel(w.asset)}
                    {w.label ? ` · ${w.label}` : ""} · added {w.createdAt}
                  </span>
                </div>
                <span className="text-xs text-muted">{w.members} member{w.members === 1 ? "" : "s"}</span>
                <StatusBadge tone={w.status === "active" ? "success" : "neutral"}>{w.status === "active" ? "Active" : "Disabled"}</StatusBadge>
                <StatusToggle wallet={w} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Pair a member with a wallet</CardTitle>
        <p className="m-0 text-xs leading-relaxed text-muted">Normally pairing is automatic. Use this to give a specific member a specific wallet. They&apos;re notified.</p>
        <PairForm wallets={wallets} />
        {pairings.length > 0 && (
          <ul className="m-0 mt-1 list-none p-0">
            {pairings.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-line-soft py-2 text-xs">
                <strong className="text-[13px]">{p.member}</strong>
                <span className="text-muted">{p.email}</span>
                <span className="ml-auto break-all text-muted">
                  {p.asset === "USDT_TON" ? "USDT" : p.asset} → <span className="font-mono">{p.address}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
