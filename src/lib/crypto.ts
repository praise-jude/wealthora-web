/**
 * Crypto deposit assets. Customers send coins to ONE company wallet per asset, then submit the transaction hash;
 * an admin verifies it on a block explorer and credits the Funding wallet.
 *
 * Addresses can be overridden with CRYPTO_*_ADDRESS environment variables. Every address is checksum-validated at
 * runtime, and an asset with an invalid address is hidden rather than shown (so a typo can never reach customers).
 */
import { isBitcoinAddress, isEthAddress, isTonAddress } from "./cryptoAddress.ts";

export type AssetId = "BTC" | "ETH" | "USDT_TON";

export const DEFAULT_ADDRESSES: Record<AssetId, string> = {
  BTC: "bc1qhkkpn4sxmvx0vnj3qxwaen5skrqp0lpy79gvyt",
  ETH: "0xF5cE3e1B39E2F2a077DaD324f42f744f7a31feC9",
  USDT_TON: "UQCndaWH0U4v3ErrDsmQPGM3WmaE60JSFNkfMmoYWQqJU6xu",
};

type Def = {
  id: AssetId;
  symbol: string;
  name: string;
  network: string;
  envKey: string;
  valid: (addr: string) => boolean;
  explorer: (hash: string) => string;
  /** Shown to the customer before they send. */
  warning: string;
  hashExample: string;
};

const defs: Def[] = [
  {
    id: "BTC",
    symbol: "BTC",
    name: "Bitcoin",
    network: "Bitcoin network",
    envKey: "CRYPTO_BTC_ADDRESS",
    valid: isBitcoinAddress,
    explorer: (h) => `https://mempool.space/tx/${encodeURIComponent(h)}`,
    warning: "Send only BTC on the Bitcoin network to this address. Other coins or networks sent here cannot be recovered.",
    hashExample: "64-character transaction ID",
  },
  {
    id: "ETH",
    symbol: "ETH",
    name: "Ethereum",
    network: "Ethereum (ERC-20) mainnet",
    envKey: "CRYPTO_ETH_ADDRESS",
    valid: isEthAddress,
    explorer: (h) => `https://etherscan.io/tx/${encodeURIComponent(h)}`,
    warning: "Send only ETH on Ethereum mainnet to this address. Tokens, or ETH on other networks (BSC, Arbitrum, etc.), cannot be recovered.",
    hashExample: "0x… transaction hash",
  },
  {
    id: "USDT_TON",
    symbol: "USDT",
    name: "Tether USDT",
    network: "TON network",
    envKey: "CRYPTO_USDT_TON_ADDRESS",
    valid: isTonAddress,
    explorer: (h) => `https://tonviewer.com/transaction/${encodeURIComponent(h)}`,
    warning: "Send only USDT on the TON network to this address. USDT on TRON, Ethereum or any other network will be lost.",
    hashExample: "transaction hash from your TON wallet",
  },
];

export type CryptoAsset = Omit<Def, "valid" | "explorer" | "envKey"> & { address: string; explorerBase: string };

/** Active assets (valid address only). Server-side: reads environment overrides. */
export function cryptoAssets(): CryptoAsset[] {
  const out: CryptoAsset[] = [];
  for (const d of defs) {
    const address = (process.env[d.envKey] || DEFAULT_ADDRESSES[d.id]).trim();
    if (!d.valid(address)) {
      console.error(`[crypto] ${d.id} deposit address failed its checksum and is HIDDEN: ${address}`);
      continue;
    }
    const { valid: _v, explorer: _e, envKey: _k, ...rest } = d;
    void _v; void _e; void _k;
    out.push({ ...rest, address, explorerBase: d.explorer("") });
  }
  return out;
}

export const explorerUrl = (id: string, hash: string) => defs.find((d) => d.id === id)?.explorer(hash) ?? "#";
export const assetLabel = (id: string) => {
  const d = defs.find((x) => x.id === id);
  return d ? `${d.symbol} · ${d.network}` : id;
};

/** Transaction hash / ID format check (lenient: hex with optional 0x, or base64/base64url for TON). */
export function normalizeTxHash(raw: string): string | null {
  const s = raw.trim();
  if (/^(0x)?[0-9a-fA-F]{16,128}$/.test(s)) return s.toLowerCase();
  if (/^[A-Za-z0-9+/_=-]{16,128}$/.test(s)) return s;
  return null;
}
