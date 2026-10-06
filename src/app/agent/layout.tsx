import type { Metadata } from "next";
import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { AgentNav } from "@/components/agent/AgentNav";
import { LivePulse } from "@/components/LivePulse";
import { Logo } from "@/components/ui/Logo";
import { formatMoney } from "@/lib/format";
import { requireAgent } from "@/server/auth";
import { realBalance } from "@/server/betting";

export const metadata: Metadata = {
  title: { default: "Agent", template: "%s · Agent · Wealthora Bet" },
  robots: { index: false, follow: false },
};

/** The Agent area: a separate address (/agent) with its own header and tabs, for shop agents only. */
export default async function AgentLayout({ children }: LayoutProps<"/agent">) {
  const agent = await requireAgent();
  const balance = await realBalance(agent.id);
  return (
    <div className="flex min-h-dvh flex-col bg-page">
      <LivePulse />
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-black print:hidden px-[clamp(16px,3vw,32px)] py-3 text-white">
        <Logo href="/agent" size={32} subLabel="Agent" />
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          <span className="flex flex-col leading-tight">
            <span className="text-[11px] text-gray-400">{agent.name} · your balance</span>
            <span className="text-lg font-extrabold tabular-nums">{formatMoney(balance / 100, "NGN", 2)}</span>
          </span>
          <Link prefetch={false} href="/dashboard/wallet#deposit" className="font-semibold text-orange hover:text-white">
            Top up
          </Link>
          <Link prefetch={false} href="/dashboard/sports" className="font-semibold text-white hover:text-orange">
            Place a bet
          </Link>
          <form action={signOut}>
            <button type="submit" className="font-semibold text-gray-300 hover:text-white">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <AgentNav />
      <main className="mx-auto flex w-full max-w-[1100px] flex-col gap-5 p-[clamp(16px,3vw,32px)]">{children}</main>
    </div>
  );
}
