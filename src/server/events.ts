import "server-only";

/**
 * Tiny bridge so every audit-log entry can be mirrored to Telegram without the database layer knowing about Telegram.
 * Loaded lazily and best-effort: a failure here can never affect the action that was audited.
 */
export function emitAudit(data: Record<string, unknown>): void {
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_ADMIN_CHAT_ID) return;
  import("./telegram")
    .then((m) => m.forwardAudit(data))
    .catch(() => {});
}
