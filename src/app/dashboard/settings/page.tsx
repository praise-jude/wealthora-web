import type { Metadata } from "next";
import { FaLock } from "react-icons/fa6";
import { ChangePasswordForm } from "@/components/landing/PasswordForms";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Settings</h1>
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
    </>
  );
}
