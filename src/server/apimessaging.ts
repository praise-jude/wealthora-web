import "server-only";
import { get, newId, nowIso, op, tableName, transact, update, withLock } from "./appwrite";
import { realBalance } from "./betting";
import { sql } from "./sql";
import { normalizePhone } from "@/lib/phone";
import { SMS_MAX_CHARS, smsPages } from "@/lib/api";
import { sendSmsDetailed, smsConfigured } from "./sms";

/**
 * Messaging API: an approved business sends SMS through our Termii account, paid per 160-character page from its Funding
 * wallet. Money first: the wallet is debited with the message row in one transaction (under the wallet lock), then Termii is
 * asked; if Termii refuses, the same amount goes straight back (one refund row per message), so nobody pays for a message
 * that wasn't sent. Daily page limit per business (set by the admin who approved it).
 */
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export type SmsResult = { ok: true; id: string; pages: number; cost: number; detail: string } | { ok: false; status: number; error: string };

export async function sendApiSms(userId: string, rawTo: string, text: string, pricePerPageNaira: number, dailyPages: number): Promise<SmsResult> {
  if (!smsConfigured()) return { ok: false, status: 503, error: "Messaging is not available right now." };
  const to = normalizePhone(String(rawTo ?? ""));
  if (!to) return { ok: false, status: 400, error: "Give \"to\" as a phone number with country code, e.g. 2348031234567." };
  const body = String(text ?? "").replace(/\r/g, "").trim();
  if (!body) return { ok: false, status: 400, error: "Give the \"message\" text." };
  if (body.length > SMS_MAX_CHARS) return { ok: false, status: 400, error: `A message can be up to ${SMS_MAX_CHARS} characters (3 pages).` };
  const pages = smsPages(body);
  const cost = Math.round(pricePerPageNaira * 100) * pages;
  const id = newId();

  const taken = await withLock(`funding:${userId}`, async (): Promise<string | null> => {
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const day = await sql<{ n: number }>(`SELECT COALESCE(SUM(pages), 0)::int AS n FROM ${tableName("api_sms")} WHERE user_id = $1 AND created_at > $2 AND status = 'sent'`, [userId, since]);
    if (Number(day.rows[0]?.n ?? 0) + pages > dailyPages) return `Daily limit of ${dailyPages.toLocaleString("en-US")} SMS pages reached.`;
    const balance = await realBalance(userId);
    if (balance < cost) return `This message costs ${naira(cost)}; your wallet has ${naira(balance)}.`;
    const at = nowIso();
    await transact([
      op.create("api_sms", id, { user_id: userId, to, pages, cost, status: "sent", note: null, created_at: at }),
      op.create("ledger_entries", `sm${id}`, { user_id: userId, wallet: "funding", amount: -cost, kind: "api_sms", status: "completed", ref: `SMS-${id.slice(0, 8).toUpperCase()}`, description: `Messaging API · SMS to ${to} · ${pages} page${pages === 1 ? "" : "s"}`, provider: "termii", created_at: at }),
    ]);
    return null;
  });
  if (taken) return { ok: false, status: 402, error: taken };

  const r = await sendSmsDetailed(to, body, undefined, SMS_MAX_CHARS);
  if (r.ok) return { ok: true, id, pages, cost, detail: r.detail };
  // Refused: give the money back (once) and mark the message failed.
  const row = await get<{ status: string }>("api_sms", id);
  if (row?.status === "sent") {
    await transact([
      op.update("api_sms", id, { status: "failed", note: r.detail.slice(0, 200) }),
      op.create("ledger_entries", `smr${id}`, { user_id: userId, wallet: "funding", amount: cost, kind: "api_sms_refund", status: "completed", ref: `SMS-${id.slice(0, 8).toUpperCase()}-R`, description: `Refund: SMS to ${to} wasn't sent`, provider: "termii", created_at: nowIso() }),
    ]).catch(() => update("api_sms", id, { note: r.detail.slice(0, 200) }).catch(() => {}));
  }
  return { ok: false, status: 502, error: `Not sent, and ${naira(cost)} is back in your wallet. The SMS provider said: ${r.detail}` };
}
