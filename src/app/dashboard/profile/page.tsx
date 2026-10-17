import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { DisplayCurrencyForm } from "@/components/dashboard/DisplayCurrencyForm";
import { COUNTRY_CURRENCY, isDisplayCurrency } from "@/lib/countries";
import { DISPLAY_COOKIE } from "@/server/displayCurrency";
import { FaIdCard } from "react-icons/fa6";
import { signOut } from "@/app/actions/auth";
import { PhoneForm } from "@/components/dashboard/PhoneForm";
import { displayPhone } from "@/lib/phone";
import { KycForm } from "@/components/dashboard/KycForm";
import { MARKETS } from "@/lib/regions";
import { memberMarket } from "@/server/localmoney";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import type { KycStatus } from "@/lib/types";
import { requireUser } from "@/server/auth";
import { kycOf } from "@/server/queries/dashboard";
import { roleLabel } from "@/server/rbac";

export const metadata: Metadata = { title: "Profile" };

const kycBadge: Record<KycStatus, [Tone, string]> = {
  not_started: ["neutral", "Not started"],
  pending: ["warning", "Pending review"],
  rejected: ["danger", "Rejected"],
  additional_info: ["warning", "More info needed"],
  verified: ["success", "Verified"],
};

export default async function ProfilePage() {
  const user = await requireUser();
  const kyc = await kycOf(user.id);
  const jar = await cookies();
  const hdrs = await headers();
  const chosen = jar.get(DISPLAY_COOKIE)?.value && isDisplayCurrency(jar.get(DISPLAY_COOKIE)!.value) ? jar.get(DISPLAY_COOKIE)!.value : "auto";
  const detected = COUNTRY_CURRENCY[(hdrs.get("x-vercel-ip-country") ?? "").toUpperCase()] ?? null;
  const [tone, label] = kycBadge[kyc.status];

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Profile</h1>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] gap-4">
        <Card className="flex flex-col gap-4 p-[22px]">
          <CardTitle>Account</CardTitle>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
            <dt className="text-muted">Name</dt>
            <dd className="m-0 font-semibold">{user.name}</dd>
            <dt className="text-muted">Email</dt>
            <dd className="m-0 truncate font-semibold">{user.email}</dd>
            <dt className="text-muted">Phone</dt>
            <dd className="m-0 font-semibold">{user.phone ? displayPhone(user.phone) : "Not added yet"}</dd>
            <dt className="text-muted">Referral code</dt>
            <dd className="m-0 font-mono font-semibold">{user.referralCode}</dd>
            <dt className="text-muted">Account type</dt>
            <dd className="m-0 font-semibold">{roleLabel[user.role]}</dd>
          </dl>
          <PhoneForm current={user.phone ? displayPhone(user.phone) : ""} />
          <DisplayCurrencyForm current={chosen} detected={detected} />
          <form action={signOut}>
            <Button type="submit" variant="outline" size="sm" className="hover:scale-100">
              Sign out
            </Button>
          </form>
        </Card>

        <Card id="kyc" className="flex scroll-mt-6 flex-col gap-4 p-[22px]">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">
              <FaIdCard className="text-orange" aria-hidden />
              Identity verification
            </CardTitle>
            <StatusBadge tone={tone}>{kyc.status === "verified" ? `${label} · Level ${kyc.level}` : label}</StatusBadge>
          </div>
          {kyc.status === "verified" && <p className="m-0 text-sm text-body">You&apos;re verified. Withdrawals are unlocked.</p>}
          {kyc.status === "pending" && <p className="m-0 text-sm text-body">Your documents are under review, usually within 24 hours. We&apos;ll notify you when it&apos;s done.</p>}
          {(kyc.status === "rejected" || kyc.status === "additional_info") && kyc.reason && (
            <p className="m-0 rounded-lg border border-peach bg-orange-tint px-4 py-3 text-sm text-body">
              <strong>Reviewer note:</strong> {kyc.reason}
            </p>
          )}
          {(kyc.status === "not_started" || kyc.status === "rejected" || kyc.status === "additional_info") && <KycForm ids={MARKETS[await memberMarket(user.id)].ids} />}
        </Card>
      </div>
    </>
  );
}
