import "server-only";
import { ASSET_IDS, type AssetId } from "@/lib/crypto";
import { formatDateTime } from "@/lib/format";
import type { CryptoPairingAdmin, CryptoWalletAdmin } from "@/lib/types";
import { create, get, getMany, isConflict, list, listAll, nowIso, Q, update, withLock } from "../appwrite";
import type { SessionUser } from "../auth";

export type WalletRow = { asset: string; address: string; label: string | null; status: "active" | "disabled"; created_at: string };

export const cryptoPairingId = (userId: string, asset: string) => `cp${userId}${asset}`;

/** Coins that currently have at least one active wallet (members can only pay in these). */
export async function activeAssetIds(): Promise<AssetId[]> {
  const rows = await listAll<{ asset: string }>("crypto_wallets", [Q.equal("status", "active"), Q.select(["asset"])]);
  const have = new Set(rows.map((r) => r.asset));
  return ASSET_IDS.filter((id) => have.has(id));
}

/**
 * The company wallet this member pays into for `asset`. Pairs on first use: the active wallet with the fewest members.
 * The pairing stays until an admin changes it or the wallet is disabled (then they are re-paired on next use).
 */
export async function getOrAssignWallet(user: SessionUser, asset: string): Promise<{ id: string; address: string } | null> {
  return withLock(`cpair:${user.id}:${asset}`, async () => {
    const pid = cryptoPairingId(user.id, asset);
    const pairing = await get<{ wallet_id: string }>("crypto_pairings", pid);
    if (pairing) {
      const w = await get<WalletRow>("crypto_wallets", pairing.wallet_id);
      if (w && w.status === "active") return { id: w.$id, address: w.address };
    }
    const candidates = await listAll<WalletRow>("crypto_wallets", [Q.equal("asset", asset), Q.equal("status", "active"), Q.asc("created_at")]);
    if (candidates.length === 0) return null;
    const used = await listAll<{ wallet_id: string }>("crypto_pairings", [Q.equal("asset", asset), Q.select(["wallet_id"])]);
    const load = new Map<string, number>();
    for (const p of used) load.set(p.wallet_id, (load.get(p.wallet_id) ?? 0) + 1);
    const chosen = [...candidates].sort((a, b) => (load.get(a.$id) ?? 0) - (load.get(b.$id) ?? 0))[0]!;
    try {
      if (pairing) await update("crypto_pairings", pid, { wallet_id: chosen.$id });
      else await create("crypto_pairings", pid, { user_id: user.id, asset, wallet_id: chosen.$id, created_at: nowIso() });
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
    return { id: chosen.$id, address: chosen.address };
  });
}

export async function listCryptoWallets(): Promise<CryptoWalletAdmin[]> {
  const [wallets, pairings] = await Promise.all([
    listAll<WalletRow>("crypto_wallets", [Q.asc("asset"), Q.asc("created_at")]),
    listAll<{ wallet_id: string }>("crypto_pairings", [Q.select(["wallet_id"])]),
  ]);
  const load = new Map<string, number>();
  for (const p of pairings) load.set(p.wallet_id, (load.get(p.wallet_id) ?? 0) + 1);
  return wallets.map((w) => ({
    id: w.$id,
    asset: w.asset,
    address: w.address,
    label: w.label,
    status: w.status,
    members: load.get(w.$id) ?? 0,
    createdAt: formatDateTime(w.created_at),
  }));
}

export async function listCryptoPairings(limit = 40): Promise<CryptoPairingAdmin[]> {
  const { rows } = await list<{ user_id: string; asset: string; wallet_id: string; created_at: string }>("crypto_pairings", [Q.desc("created_at"), Q.limit(limit)]);
  const [users, wallets] = await Promise.all([
    getMany<{ name: string; email: string }>("users", rows.map((r) => r.user_id)),
    getMany<WalletRow>("crypto_wallets", rows.map((r) => r.wallet_id)),
  ]);
  return rows.map((r) => {
    const w = wallets.get(r.wallet_id);
    return {
      id: r.$id,
      member: users.get(r.user_id)?.name ?? "Unknown user",
      email: users.get(r.user_id)?.email ?? "",
      asset: r.asset,
      address: w ? `${w.address}${w.status === "disabled" ? " (disabled)" : ""}` : "(removed)",
      createdAt: formatDateTime(r.created_at),
    };
  });
}
