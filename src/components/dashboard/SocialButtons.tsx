"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FaCopy, FaStar } from "react-icons/fa6";
import { copyBetAction, favouriteAction, followAction, setTipsterAction, type SocialState } from "@/app/actions/social";
import { cn } from "@/components/ui/cn";

const btn = "inline-flex h-9 items-center gap-1.5 rounded-md border border-line px-3 text-xs font-semibold text-ink hover:border-orange hover:text-orange disabled:opacity-60";

function Note({ state }: { state: SocialState }) {
  if (!state?.error && !state?.success) return null;
  return <p className={cn("m-0 text-xs", state.error ? "text-danger" : "text-success")}>{state.error ?? state.success}</p>;
}

export function TipsterToggle({ on }: { on: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<SocialState>(undefined);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        disabled={pending}
        className={on ? btn : "h-10 w-fit rounded-full bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60"}
        onClick={() =>
          start(async () => {
            setState(await setTipsterAction(!on));
            router.refresh();
          })
        }
      >
        {on ? "Stop being a public tipster" : "Become a public tipster"}
      </button>
      <Note state={state} />
    </div>
  );
}

export function FollowButton({ tipsterId, following }: { tipsterId: string; following: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<SocialState>(undefined);
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        className={following ? btn : "h-9 rounded-full bg-orange px-5 text-xs font-bold text-white hover:bg-blue disabled:opacity-60"}
        onClick={() =>
          start(async () => {
            setState(await followAction(tipsterId, !following));
            router.refresh();
          })
        }
      >
        {following ? "Following ✓" : "Follow"}
      </button>
      <Note state={state} />
    </span>
  );
}

export function CopyBetButton({ betId }: { betId: string }) {
  const router = useRouter();
  const [state, setState] = useState<SocialState>(undefined);
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        className={btn}
        onClick={() =>
          start(async () => {
            const r = await copyBetAction(betId);
            if (r?.code) router.push(`/dashboard/sports?code=${r.code}`);
            else setState(r);
          })
        }
      >
        <FaCopy aria-hidden /> {pending ? "Copying…" : "Copy bet"}
      </button>
      <Note state={state} />
    </span>
  );
}

/** A small star that adds a team or league to the member's favourites. */
export function FavStar({ kind, name, on }: { kind: "team" | "league"; name: string; on: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(on);
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-pressed={value}
      aria-label={`${value ? "Remove" : "Add"} ${name} ${value ? "from" : "to"} favourites`}
      title={value ? "Remove from favourites" : "Add to favourites"}
      onClick={() =>
        start(async () => {
          setValue(!value);
          const r = await favouriteAction(kind, name, !value);
          if (r?.error) setValue(value);
          router.refresh();
        })
      }
      className={cn("inline-grid size-6 place-items-center rounded text-xs", value ? "text-orange" : "text-muted hover:text-orange")}
    >
      <FaStar aria-hidden />
    </button>
  );
}
