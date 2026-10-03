/**
 * Crypto deposit assets (metadata only). The actual wallet addresses are managed by admins in Admin → Crypto and paired to
 * members, exactly like bank accounts. Every address is checksum-validated when an admin adds it.
 */
import { isBitcoinAddress, isEthAddress, isPiAddress, isTonAddress } from "./cryptoAddress.ts";

export type AssetId = "BTC" | "ETH" | "USDT_TON" | "PI";

/** Coins that need a memo on the transfer, because every member shares one company address. */
export const NEEDS_MEMO: AssetId[] = ["USDT_TON", "PI"];
/** Coins without a reliable open-market naira price: the reviewing admin sets the naira value when verifying. */
export const NO_MARKET_RATE: AssetId[] = ["PI"];

/** The company wallets first loaded into the database by `npm run db:seed-wallets`. Admins can add more or disable these. */
export const DEFAULT_ADDRESSES: Record<AssetId, string> = {
  BTC: "bc1qhkkpn4sxmvx0vnj3qxwaen5skrqp0lpy79gvyt",
  ETH: "0xF5cE3e1B39E2F2a077DaD324f42f744f7a31feC9",
  USDT_TON: "UQCndaWH0U4v3ErrDsmQPGM3WmaE60JSFNkfMmoYWQqJU6xu",
  PI: "GAPYUOKTCM6CZJEDKQT6BVHIATN6BWUJCR6P2OOPLGMC73CTQKUTIWXI",
};

export type CryptoAssetMeta = {
  id: AssetId;
  symbol: string;
  name: string;
  network: string;
  /** Shown to the member before they send. */
  warning: string;
  hashExample: string;
};

type Def = CryptoAssetMeta & { valid: (addr: string) => boolean; explorer: (hash: string) => string };

const defs: Def[] = [
  {
    id: "BTC",
    symbol: "BTC",
    name: "Bitcoin",
    network: "Bitcoin network",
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
    valid: isTonAddress,
    explorer: (h) => `https://tonviewer.com/transaction/${encodeURIComponent(h)}`,
    warning: "Send only USDT on the TON network to this address. USDT on TRON, Ethereum or any other network will be lost.",
    hashExample: "transaction hash from your TON wallet",
  },
  {
    id: "PI",
    symbol: "PI",
    name: "Pi",
    network: "Pi Network mainnet",
    valid: isPiAddress,
    explorer: (h) => `https://blockexplorer.minepi.com/mainnet/transactions/${encodeURIComponent(h)}`,
    warning: "Send only Pi on the Pi Network mainnet to this address, and include the memo shown. Pi from another network, or a transfer without the memo, may not be matched or recovered.",
    hashExample: "64-character Pi transaction ID",
  },
];

export const ASSET_IDS = defs.map((d) => d.id);
export const isAssetId = (v: string): v is AssetId => (ASSET_IDS as string[]).includes(v);

export const assetMeta = (id: string): CryptoAssetMeta | undefined => {
  const d = defs.find((x) => x.id === id);
  return d ? { id: d.id, symbol: d.symbol, name: d.name, network: d.network, warning: d.warning, hashExample: d.hashExample } : undefined;
};
export const allAssetMeta = (): CryptoAssetMeta[] => ASSET_IDS.map((id) => assetMeta(id)!);

/** Checksum-validate an address for an asset (Bech32 / EIP-55 / TON CRC16). */
export const validAddress = (id: string, addr: string): boolean => defs.find((d) => d.id === id)?.valid(addr) ?? false;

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
