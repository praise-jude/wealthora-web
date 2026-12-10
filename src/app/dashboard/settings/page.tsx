import type { Metadata } from "next";
import { DataSaverToggle } from "@/components/DataSaver";
import { UssdPinForm } from "@/components/dashboard/UssdPinForm";
import { isLite } from "@/server/lite";
import { FaBell, FaLock, FaShieldHalved } from "react-icons/fa6";
import { AlertsCard } from "@/components/dashboard/AlertsCard";
import { TwoStepCard } from "@/components/dashboard/TwoStepCard";
import { ChangePasswordForm } from "@/components/landing/PasswordForms";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { get } from "@/server/appwrite";
import { requireUser } from "@/server/auth";
import { mailConfigured } from "@/server/mail";
import { vapidKeys } from "@/server/push";
import { isAdminRole } from "@/server/rbac";
import { smsAlertsReady, whatsappConfigured } from "@/server/sms";
import { twoStepStatus } from "@/server/twostep";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: PageProps<"/dashboard/settings">) {
  const user = await requireUser();
  const { twostep } = await searchParams;
  const [two, prefs, keys] = await Promise.all([
    twoStepStatus(user.id),
    get<{ notify_email: boolean | null; notify_sms: boolean | null; notify_whatsapp: boolean | null; notify_tips: boolean | null; ussd_pin: string | null }>("users", user.id),
    vapidKeys().catch(() => null),
  ]);
  const lite = await isLite();

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Settings</h1>
      {process.env.USSD_SECRET && process.env.NEXT_PUBLIC_USSD_CODE && (
        <Card className="flex flex-col gap-3 p-[22px]">
          <CardTitle>Bet by USSD</CardTitle>
          <p className="m-0 text-sm text-body">
            Dial <strong>{process.env.NEXT_PUBLIC_USSD_CODE}</strong> from {user.phone ? <strong>{user.phone}</strong> : "the phone number on your Profile"} to check your balance and place bets with a booking code,
            no internet needed. Your 4-digit PIN confirms every bet.
          </p>
          <UssdPinForm hasPin={Boolean(prefs?.ussd_pin)} />
        </Card>
      )}
      <Card className="flex flex-col gap-2 p-[22px]">
        <CardTitle>Data saver</CardTitle>
        <DataSaverToggle on={lite} />
      </Card>
      {twostep === "required" && !two.on && (
        <p role="alert" className="m-0 rounded-lg border border-peach bg-orange-tint px-4 py-3 text-sm text-body">
          <strong>Set up two-step login to open the Admin Centre.</strong> This platform requires it for every admin account. It takes about two minutes.
        </p>
      )}
      <Card className="flex flex-col gap-4 p-[22px]">
        <CardTitle className="flex items-center gap-2">
          <FaLock className="text-orange" aria-hidden />
          Password
        </CardTitle>
        <p className="m-0 text-sm text-body">
          Signed in as <strong>{user.email}</strong>. Use a long, unique password you don&apos;t use anywhere else.
        </p>
        <ChangePasswordForm />
      </Card>

      <Card id="two-step" className="flex scroll-mt-6 flex-col gap-4 p-[22px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <FaShieldHalved className="text-orange" aria-hidden />
            Two-step login
          </CardTitle>
          <StatusBadge tone={two.on ? "success" : isAdminRole(user.role) ? "warning" : "neutral"}>{two.on ? "On" : "Off"}</StatusBadge>
        </div>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          {two.on
            ? "Signing in needs your password and a 6-digit code from your authenticator app. The same code is asked for when you request a withdrawal."
            : "Add a second lock to your account: after your password, you enter a 6-digit code from an authenticator app on your phone. Even someone who learns your password can't sign in or withdraw without your phone."}
        </p>
        <TwoStepCard on={two.on} recoveryLeft={two.recoveryLeft} />
      </Card>

      <Card id="alerts" className="flex scroll-mt-6 flex-col gap-4 p-[22px]">
        <CardTitle className="flex items-center gap-2">
          <FaBell className="text-orange" aria-hidden />
          Alerts
        </CardTitle>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Everything is always listed under Notifications. Choose where else you want to hear about bet results, deposits, withdrawals and support replies.
        </p>
        <AlertsCard
          email={Boolean(prefs?.notify_email)}
          sms={Boolean(prefs?.notify_sms)}
          whatsapp={Boolean(prefs?.notify_whatsapp)}
          tips={Boolean(prefs?.notify_tips)}
          whatsappReady={whatsappConfigured()}
          emailReady={mailConfigured()}
          smsReady={smsAlertsReady()}
          hasPhone={Boolean(user.phone)}
          pushKey={keys?.publicKey ?? null}
        />
      </Card>
    </>
  );
}
