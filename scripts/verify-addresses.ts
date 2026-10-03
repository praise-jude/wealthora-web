/**
 * Check the deposit wallet addresses (real checksums). Run before going live and after any address change:
 *   npm run verify-addresses
 */
import "./load-env.ts";
import { ethHasChecksum, isBitcoinAddress, isEthAddress, isPiAddress, isTonAddress, keccak256 } from "../src/lib/cryptoAddress.ts";
import { DEFAULT_ADDRESSES } from "../src/lib/crypto.ts";

const hex = (u: Uint8Array) => [...u].map((b) => b.toString(16).padStart(2, "0")).join("");
const enc = new TextEncoder();

// Self-test the hash against known Keccak-256 vectors so a broken implementation can't pass bad addresses.
const vectors: [string, string][] = [
  ["", "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470"],
  ["abc", "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45"],
];
for (const [input, want] of vectors) {
  if (hex(keccak256(enc.encode(input))) !== want) {
    console.error(`Keccak self-test FAILED for "${input}"`);
    process.exit(2);
  }
}
console.log("Keccak-256 self-test: ok\n");

const btc = process.env.CRYPTO_BTC_ADDRESS || DEFAULT_ADDRESSES.BTC;
const eth = process.env.CRYPTO_ETH_ADDRESS || DEFAULT_ADDRESSES.ETH;
const ton = process.env.CRYPTO_USDT_TON_ADDRESS || DEFAULT_ADDRESSES.USDT_TON;
const pi = process.env.CRYPTO_PI_ADDRESS || DEFAULT_ADDRESSES.PI;

let bad = 0;
const report = (name: string, addr: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "VALID  " : "INVALID"} ${name.padEnd(10)} ${addr} ${extra}`);
  if (!ok) bad++;
};
report("BTC", btc, isBitcoinAddress(btc), "(Bech32 checksum)");
report("ETH", eth, isEthAddress(eth), ethHasChecksum(eth) ? "(EIP-55 checksum verified)" : "(all one case: format OK but NO checksum protection, so double-check it)");
report("USDT/TON", ton, isTonAddress(ton), "(CRC16 checksum)");
report("PI", pi, isPiAddress(pi), "(Stellar-style CRC16 checksum)");
console.log(bad ? `\n${bad} address(es) FAILED. Do not accept deposits until fixed.` : "\nAll addresses pass their checksums.");
process.exit(bad ? 1 : 0);
