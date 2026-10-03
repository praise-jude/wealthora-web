/**
 * Address validation with REAL checksums, so a typo in a deposit address is caught before customers send money to it.
 *   - Bitcoin: Bech32 / Bech32m checksum (bc1…)
 *   - Ethereum: EIP-55 mixed-case checksum (Keccak-256)
 *   - TON: user-friendly address CRC16-XMODEM checksum (UQ… / EQ…)
 * Pure TypeScript with no dependencies (runs in Next.js and in plain Node scripts).
 */

// ---------- Keccak-256 (the Ethereum hash; NOT NIST SHA3-256) ----------
const MASK = (1n << 64n) - 1n;
const RC: bigint[] = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n, 0x000000000000808bn, 0x0000000080000001n,
  0x8000000080008081n, 0x8000000000008009n, 0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n,
  0x000000000000800an, 0x800000008000000an, 0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];
const ROT = [
  [0, 36, 3, 41, 18],
  [1, 44, 10, 45, 2],
  [62, 6, 43, 15, 61],
  [28, 55, 25, 21, 56],
  [27, 20, 39, 8, 14],
];
const rotl = (v: bigint, n: number) => (n === 0 ? v : ((v << BigInt(n)) | (v >> BigInt(64 - n))) & MASK);

function keccakF(s: bigint[]) {
  for (let round = 0; round < 24; round++) {
    const C: bigint[] = [];
    for (let x = 0; x < 5; x++) C[x] = s[x]! ^ s[x + 5]! ^ s[x + 10]! ^ s[x + 15]! ^ s[x + 20]!;
    for (let x = 0; x < 5; x++) {
      const D = C[(x + 4) % 5]! ^ rotl(C[(x + 1) % 5]!, 1);
      for (let y = 0; y < 5; y++) s[x + 5 * y] = s[x + 5 * y]! ^ D;
    }
    const B: bigint[] = new Array(25).fill(0n);
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) B[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(s[x + 5 * y]!, ROT[x]![y]!);
    for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) s[x + 5 * y] = B[x + 5 * y]! ^ (~B[((x + 1) % 5) + 5 * y]! & MASK & B[((x + 2) % 5) + 5 * y]!);
    s[0] = s[0]! ^ RC[round]!;
  }
}

export function keccak256(input: Uint8Array): Uint8Array {
  const rate = 136;
  const padded = new Uint8Array(Math.ceil((input.length + 1) / rate) * rate);
  padded.set(input);
  padded[input.length] ^= 0x01;
  padded[padded.length - 1] ^= 0x80;
  const state: bigint[] = new Array(25).fill(0n);
  for (let off = 0; off < padded.length; off += rate) {
    for (let i = 0; i < rate / 8; i++) {
      let lane = 0n;
      for (let b = 7; b >= 0; b--) lane = (lane << 8n) | BigInt(padded[off + i * 8 + b]!);
      state[i] = state[i]! ^ lane;
    }
    keccakF(state);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) for (let b = 0; b < 8; b++) out[i * 8 + b] = Number((state[i]! >> BigInt(8 * b)) & 0xffn);
  return out;
}

const hex = (u: Uint8Array) => [...u].map((b) => b.toString(16).padStart(2, "0")).join("");

// ---------- Ethereum (EIP-55) ----------
export function isEthAddress(addr: string): boolean {
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return false;
  const body = addr.slice(2);
  // All-lowercase or all-uppercase carries no checksum. Mixed case MUST match EIP-55.
  if (body === body.toLowerCase() || body === body.toUpperCase()) return true;
  const hash = hex(keccak256(new TextEncoder().encode(body.toLowerCase())));
  for (let i = 0; i < 40; i++) {
    const c = body[i]!;
    if (/[a-f]/i.test(c) && (parseInt(hash[i]!, 16) >= 8) !== (c === c.toUpperCase())) return false;
  }
  return true;
}

/** True when the address carries an EIP-55 checksum (mixed case), i.e. a typo would have been caught above. */
export const ethHasChecksum = (addr: string) => /[a-f]/.test(addr.slice(2)) && /[A-F]/.test(addr.slice(2));

// ---------- Bitcoin (Bech32 / Bech32m) ----------
const B32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

function polymod(values: number[]): number {
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= GEN[i]!;
  }
  return chk >>> 0;
}

export function isBitcoinAddress(addr: string): boolean {
  if (addr !== addr.toLowerCase() && addr !== addr.toUpperCase()) return false;
  const a = addr.toLowerCase();
  const pos = a.lastIndexOf("1");
  if (pos < 1 || pos + 7 > a.length || a.length > 90) return false;
  const hrp = a.slice(0, pos);
  if (hrp !== "bc") return false; // mainnet only
  const data: number[] = [];
  for (const ch of a.slice(pos + 1)) {
    const i = B32.indexOf(ch);
    if (i < 0) return false;
    data.push(i);
  }
  const hrpExpanded = [...hrp].map((c) => c.charCodeAt(0) >> 5).concat([0], [...hrp].map((c) => c.charCodeAt(0) & 31));
  const check = polymod([...hrpExpanded, ...data]);
  const version = data[0]!;
  const expected = version === 0 ? 1 : 0x2bc930a9; // bech32 for v0, bech32m for v1+
  if (check !== expected) return false;
  // Witness program length rules for v0: 20 (P2WPKH) or 32 (P2WSH) bytes → 32 or 52 data chars + 1 version + 6 checksum.
  const programChars = data.length - 1 - 6;
  if (version === 0) return programChars === 32 || programChars === 52;
  return version <= 16;
}

// ---------- TON (user-friendly address) ----------
function crc16xmodem(bytes: Uint8Array): number {
  let crc = 0;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

export function isTonAddress(addr: string): boolean {
  if (!/^[A-Za-z0-9_-]{48}$/.test(addr)) return false;
  const bytes = Uint8Array.from(atob(addr.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  if (bytes.length !== 36) return false;
  const tag = bytes[0]!;
  if (![0x11, 0x51, 0x91, 0xd1].includes(tag)) return false; // bounceable / non-bounceable (+ testnet flag 0x80)
  if (tag & 0x80) return false; // testnet
  const crc = (bytes[34]! << 8) | bytes[35]!;
  return crc16xmodem(bytes.slice(0, 34)) === crc;
}

/**
 * Pi Network uses Stellar-style account IDs: "G" + 55 base32 characters = version byte 0x30 + 32-byte public key + a
 * CRC16-XModem checksum (little-endian) over those 33 bytes. A single typo almost always fails the checksum.
 */
export function isPiAddress(addr: string): boolean {
  if (!/^G[A-Z2-7]{55}$/.test(addr)) return false;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of addr) {
    value = (value << 5) | alphabet.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  if (out.length !== 35 || out[0] !== 0x30) return false;
  const crc = out[33]! | (out[34]! << 8);
  return crc16xmodem(Uint8Array.from(out.slice(0, 33))) === crc;
}
