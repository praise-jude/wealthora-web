import "server-only";
import { create, get, getMany, nowIso, op, transact, update } from "./appwrite";
import { kycUnfinished } from "./broadcast";
import { alertEmail, mailConfigured, sendMail } from "./mail";
import { pushToUser } from "./push";
import { cleanKycReminder, type KycReminder } from "@/lib/kycreminder";
import { site } from "@/lib/site";

const DAY = 86_400_000;
const ROW = "kycReminder";
const RUN = "kycReminderRun";

export async function getKycReminder(): Promise<KycReminder> {
  const row = await get<{ value: string }>("settings", ROW).catch(() => null);
  try {
    return cleanKycReminder(row ? JSON.parse(row.value) : {});
  } catch {
    return cleanKycReminder({});
  }
}

export async function saveKycReminder(v: KycReminder, adminId: string): Promise<void> {
  const value = JSON.stringify(v);
  if (await get("settings", ROW).catch(() => null)) await update("settings", ROW, { value, updated_by: adminId, updated_at: nowIso() });
  else await transact([op.create("settings", ROW, { value, updated_by: adminId, updated_at: nowIso() })]);
}

/**
 * The automatic KYC reminder (run from housekeeping, at most once an hour). Each member who still has to act on KYC (see
 * kycUnfinished) and joined over a day ago gets reminder 1, then one more every `days` days, up to `max`: in Notifications, as a
 * push alert, and by email when that's ticked. Reminder k has the fixed id kycr<member><k>, so nobody gets the same one twice
 * and the count survives changes to the text. A member who sends KYC drops out of the list straight away. Returns how many went.
 */
export async function sendKycReminders(now = Date.now()): Promise<number> {
  const cfg = await getKycReminder();
  if (!cfg.on) return 0;
  const ran = await get<{ value: string }>("settings", RUN).catch(() => null);
  if (ran && now - Date.parse(ran.value) < 3_600_000) return 0;
  if (ran) await update("settings", RUN, { value: new Date(now).toISOString(), updated_at: nowIso() });
  else await transact([op.create("settings", RUN, { value: new Date(now).toISOString(), updated_by: null, updated_at: nowIso() })]);

  const members = (await kycUnfinished()).filter((m) => m.created_at && now - Date.parse(m.created_at) > DAY && !m.email.endsWith("@wealthora.test"));
  const email = cfg.email && mailConfigured();
  let sent = 0;
  for (const m of members) {
    if (sent >= 200) break; // the rest go on the next run
    const ids = Array.from({ length: cfg.max }, (_, i) => `kycr${m.$id}${i + 1}`.slice(0, 80));
    const had = [...(await getMany<{ created_at: string }>("notifications", ids)).values()];
    if (had.length >= cfg.max) continue;
    const last = Math.max(0, ...had.map((n) => Date.parse(n.created_at)));
    if (had.length && now - last < cfg.days * DAY) continue;
    try {
      await create("notifications", ids[had.length]!, { user_id: m.$id, title: cfg.title, body: cfg.body, read_at: null, created_at: nowIso() });
    } catch {
      continue; // sent by another server at the same moment
    }
    sent++;
    await pushToUser(m.$id, { title: cfg.title, body: cfg.body }).catch(() => {});
    if (email)
      await sendMail({
        to: m.email,
        ...alertEmail(m.name, cfg.title, cfg.body, site.url, { path: "/dashboard/profile#kyc", button: "Finish my KYC", why: "You get this because you have an account with us and haven't finished identity checks." }),
      });
  }
  return sent;
}
