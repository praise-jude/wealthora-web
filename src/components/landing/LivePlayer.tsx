import Link from "next/link";
import { playerSrc } from "@/lib/stream";
import { site } from "@/lib/site";

/**
 * A match's live video on the public pages. `membersOnly` (Settings): visitors see a sign-in prompt and members watch on their
 * match page (where depositing members only can play it); otherwise anyone can watch here.
 */
export function LivePlayer({ stream, title, membersOnly, memberHref }: { stream: string; title: string; membersOnly: boolean; memberHref: string }) {
  if (membersOnly)
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl bg-black px-6 py-10 text-center text-white">
        <span className="text-lg font-extrabold">▶ This match is streamed live on Wealthora</span>
        <span className="text-sm text-gray-300">Sign in to watch it with live stats and the watch-party chat.</span>
        <Link href={`/sign-in?next=${encodeURIComponent(memberHref)}`} prefetch={false} className="mt-1 inline-flex h-10 items-center rounded-full bg-orange px-6 text-sm font-bold text-white no-underline hover:bg-blue">
          Sign in to watch
        </Link>
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-black">
        <iframe
          src={playerSrc(stream, site.url)}
          title={title}
          className="absolute inset-0 size-full"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
      <span className="text-xs text-muted">
        Watching with friends? <Link href={`/sign-in?next=${encodeURIComponent(memberHref)}`} prefetch={false}>Sign in</Link> for the live watch-party chat.
      </span>
    </div>
  );
}
