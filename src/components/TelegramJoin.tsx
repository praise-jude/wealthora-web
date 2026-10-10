import { FaTelegram } from "react-icons/fa6";
import { site } from "@/lib/site";

/** "Join our Telegram channel" banner: daily AI tips and results, free. `compact` = a slimmer strip. */
export function TelegramJoin({ compact }: { compact?: boolean }) {
  return (
    <a
      href={site.telegramChannel}
      target="_blank"
      rel="noopener noreferrer"
      className={`group flex items-center gap-4 rounded-2xl bg-[linear-gradient(120deg,#0b3a5b,#229ED9)] text-white no-underline shadow-card ${compact ? "p-4" : "p-5 sm:p-6"}`}
    >
      <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-white text-[#229ED9] ${compact ? "size-11 text-2xl" : "size-14 text-3xl"}`}>
        <FaTelegram />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <strong className={compact ? "text-base" : "text-lg sm:text-xl"}>Get our free AI tips on Telegram</strong>
        <span className="text-sm text-white/85">Every morning: today&apos;s best picks with their chances. Every night: the results, wins and losses. Join free.</span>
      </span>
      <span className="hidden shrink-0 rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold text-[#0b3a5b] group-hover:bg-yellow-200 sm:inline-block">Join channel</span>
    </a>
  );
}
