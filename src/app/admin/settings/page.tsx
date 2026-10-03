import type { Metadata } from "next";
import { SettingsForm } from "@/components/admin/SettingsForm";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Settings" };

export default async function AdminSettingsPage() {
  await requireAdmin("settings.manage");
  const values = await getSettings();
  return (
    <Card className="flex flex-col gap-4 p-5">
      <CardTitle>Platform rules</CardTitle>
      <p className="m-0 max-w-2xl text-xs leading-relaxed text-muted">
        These rules apply to every member and take effect immediately. Only super admins can change them, every change needs a reason, and each change is recorded in the audit log.
      </p>
      <SettingsForm values={values} />
    </Card>
  );
}
