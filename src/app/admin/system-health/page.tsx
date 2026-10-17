import type { Metadata } from "next";
import { SystemHealthGrid } from "@/components/admin/SystemHealthGrid";
import { Card } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { systemHealth } from "@/server/queries/admin";
import { can } from "@/server/rbac";
import { telegramConfigured, telegramReady, telegramWebhookInfo } from "@/server/telegram";
import { TelegramCard } from "@/components/admin/TelegramCard";
import { TipsChannelCard } from "@/components/admin/TipsChannelCard";
import { tipsChannelStatus } from "@/server/tipsposter";
import { SmsTestCard } from "@/components/admin/SmsTestCard";
import { LaunchCard } from "@/components/admin/LaunchCard";
import { launchChecklist } from "@/server/launch";
import { WhatsAppTestCard } from "@/components/admin/WhatsAppTestCard";
import { adminWhatsappNumbers, whatsappCloudConfigured } from "@/server/whatsapp";
import { getSettings } from "@/server/settings";
import { EmailTestCard } from "@/components/admin/EmailTestCard";
import { ProChannelCard } from "@/components/admin/ProChannelCard";
import { proChannelMembers, proChannelState } from "@/server/prochannel";
import { mailConfigured } from "@/server/mail";
import { smsConfigured } from "@/server/sms";
import { AssistantTestCard } from "@/components/admin/AssistantTestCard";
import { AutoRepairCard } from "@/components/admin/AutoRepairCard";
import { repairHistory } from "@/server/autorepair";
import { assistantStatus } from "@/server/assistant";

export const metadata: Metadata = { title: "System Health" };

export default async function SystemHealthPage() {
  const admin = await requireAdmin("health.read");
  const [items, hook, repairs, tipsChannel, checks, cfgNow] = await Promise.all([systemHealth(), telegramWebhookInfo(), repairHistory(12).catch(() => []), tipsChannelStatus().catch(() => null), launchChecklist().catch(() => []), getSettings()]);

  return (
    <Card className="flex flex-col gap-4 p-5">
      <LaunchCard checks={checks} bettingOn={cfgNow.realBetting} canManage={can(admin.role, "settings.manage")} />
      <SystemHealthGrid items={items} />
      <p className="m-0 text-xs leading-relaxed text-muted">
        &quot;Not configured&quot; means the provider&apos;s key is missing from the server environment (see .env.example). Payment providers also show
        Degraded when they had failed transactions in the last 24 hours.
      </p>
      <AutoRepairCard runs={repairs} />
      <AssistantTestCard status={assistantStatus()} />
      {tipsChannel && <TipsChannelCard status={tipsChannel} />}
      <ProChannelCard state={await proChannelState().catch(() => ({ chatId: null, title: null, link: null, fromEnv: false }))} botReady={telegramReady()} protect={await proChannelMembers().catch(() => ({ locked: false, members: [] }))} />
      <TelegramCard
        status={{
          tokenSet: telegramConfigured(),
          secretSet: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET),
          chatSet: Boolean(process.env.TELEGRAM_ADMIN_CHAT_ID),
          webhookUrl: hook?.url ?? "",
          pending: hook?.pending ?? 0,
          lastError: hook?.lastError ?? null,
          canActivate: can(admin.role, "settings.manage"),
        }}
      />
      <EmailTestCard ready={mailConfigured()} from={(process.env.MAIL_FROM || process.env.SMTP_USER || "").replace(/^.*<|>$/g, "")} canSend={can(admin.role, "settings.manage")} defaultTo={admin.email} />
      <WhatsAppTestCard ready={whatsappCloudConfigured()} template={process.env.WHATSAPP_ALERT_TEMPLATE?.trim() ?? ""} numbers={adminWhatsappNumbers((await getSettings()).adminWhatsapp)} canSend={can(admin.role, "settings.manage")} />
      <SmsTestCard ready={smsConfigured()} sender={process.env.TERMII_SENDER_ID || "Termii number"} canSend={can(admin.role, "settings.manage")} defaultPhone={admin.phone ?? ""} />
    </Card>
  );
}
