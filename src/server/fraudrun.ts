import "server-only";
import { bulkCreate, get, listAll, newId, nowIso, op, Q, transact } from "./appwrite";
import { bettingSignals, staffIds } from "./fraudchecks";

/**
 * Look for accounts that share an address, referrers who share an address with the person they referred, and betting and money
 * patterns worth a look. Writes new alerts to fraud_flags (never duplicates an open one) and returns how many. Signals to
 * review, not proof: families, offices and mobile networks share addresses, and some members are simply good or lucky.
 */
export async function scanFraud(): Promise<number> {
  const sessions = await listAll<{ user_id: string; ip: string | null }>("sessions", [Q.select(["user_id", "ip"])]);
  const staff = await staffIds();
  const byIp = new Map<string, Set<string>>();
  for (const s of sessions) if (s.ip && s.ip !== "unknown" && !staff.has(s.user_id)) (byIp.get(s.ip) ?? byIp.set(s.ip, new Set()).get(s.ip)!).add(s.user_id);

  const existing = new Set((await listAll<{ detail: string }>("fraud_flags", [Q.select(["detail"])])).map((f) => f.detail));
  const now = nowIso();
  const found: Record<string, unknown>[] = [];
  const mask = (ip: string) => ip.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)/, "$1.$2.$3.x").replace(/:[0-9a-f]*$/i, ":x");
  for (const [ip, users] of byIp) {
    if (users.size < 3) continue;
    const detail = `${users.size} accounts sign in from the same address (${mask(ip)})`;
    if (existing.has(detail)) continue;
    found.push({ $id: newId(), user_id: [...users][0], kind: "device", detail, status: "open", created_at: now });
  }

  const refd = await listAll<{ referred_by: string }>("users", [Q.isNotNull("referred_by"), Q.select(["referred_by"])]);
  for (const u of refd) {
    const a = [...byIp].find(([, set]) => set.has(u.$id) && set.has(u.referred_by));
    if (!a) continue;
    const detail = `A referrer and the person they referred sign in from the same address (${mask(a[0])})`;
    if (existing.has(detail)) continue;
    existing.add(detail);
    found.push({ $id: newId(), user_id: u.$id, kind: "self_referral", detail, status: "open", created_at: now });
  }

  // Betting and money patterns (real money). One open alert per member per kind, so re-running doesn't pile up copies.
  const openNow = new Set((await listAll<{ user_id: string | null; kind: string }>("fraud_flags", [Q.equal("status", "open"), Q.select(["user_id", "kind"])])).map((f) => `${f.user_id}:${f.kind}`));
  for (const s of await bettingSignals()) {
    if (openNow.has(`${s.userId}:${s.kind}`)) continue;
    found.push({ $id: newId(), user_id: s.userId, kind: s.kind, detail: s.detail.slice(0, 300), status: "open", created_at: now });
  }
  if (found.length) await bulkCreate("fraud_flags", found);
  return found.length;
}

/** Run the scan once a Lagos day, from housekeeping. Returns new alerts, or 0 if it already ran today. */
export async function scanFraudDaily(now = Date.now()): Promise<number> {
  const day = new Date(now + 3_600_000).toISOString().slice(0, 10);
  const marker = await get<{ value: string }>("settings", "fraudScanDay");
  if (marker?.value === day) return 0;
  const at = nowIso();
  await transact([marker ? op.update("settings", "fraudScanDay", { value: day, updated_at: at }) : op.create("settings", "fraudScanDay", { value: day, updated_by: null, updated_at: at })]).catch(() => {});
  const n = await scanFraud();
  if (n) {
    await transact([op.create("audit_log", newId(), { actor_id: null, actor_label: "Daily fraud scan", action: `found ${n} new alert${n === 1 ? "" : "s"} to review`, target: null, reason: null, ip: null, created_at: at })]).catch(() => {});
  }
  return n;
}
