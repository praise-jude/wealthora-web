"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { claimMissionAction, payCashbackAction, type LoyaltyState } from "@/app/actions/loyalty";

function Note({ state }: { state: LoyaltyState }) {
  if (!state) return null;
  return (
    <p role={state.error ? "alert" : "status"} className={`m-0 text-xs ${state.error ? "text-danger" : "text-success"}`}>
      {state.error ?? state.success}
    </p>
  );
}

export function ClaimButton({ missionId }: { missionId: string }) {
  const router = useRouter();
  const [state, setState] = useState<LoyaltyState>(undefined);
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setState(await claimMissionAction(missionId));
            router.refresh();
          })
        }
        className="h-9 rounded-full bg-orange px-4 text-xs font-bold text-white hover:bg-blue disabled:opacity-60"
      >
        {pending ? "Claiming…" : "Claim"}
      </button>
      <Note state={state} />
    </span>
  );
}

export function PayCashbackButton() {
  const router = useRouter();
  const [state, setState] = useState<LoyaltyState>(undefined);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm("Pay last week's VIP cashback into members' Reward wallets now?")) return;
          start(async () => {
            setState(await payCashbackAction());
            router.refresh();
          });
        }}
        className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60"
      >
        {pending ? "Paying…" : "Pay last week's cashback"}
      </button>
      <Note state={state} />
    </div>
  );
}
