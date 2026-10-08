import type { Metadata } from "next";
import Link from "next/link";
import { AiChatRow } from "@/components/admin/AiChatRow";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";
import { assistantStatus, chatLog } from "@/server/assistant";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "AI chats" };
export const dynamic = "force-dynamic";

/** Everything members asked Ask Wealthora and what it answered, with search and flagging of bad answers. */
export default async function AiChatsPage({ searchParams }: PageProps<"/admin/ai-chats">) {
  await requireAdmin("support.manage");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : "";
  const flaggedOnly = sp.flagged === "1";
  const [log, cfg] = await Promise.all([chatLog({ q, flaggedOnly, limit: 150 }), getSettings()]);
  const status = assistantStatus();

  return (
    <>
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Ask Wealthora: chat log</CardTitle>
        <p className="m-0 max-w-3xl text-sm leading-relaxed text-body">
          Every question members ask the AI assistant and its answer. Flag any answer that is wrong or unsuitable, with a note, so the assistant&apos;s instructions can be
          tightened. The assistant can&apos;t place bets, move money or see other members; it only explains and suggests picks at your normal odds.
        </p>
        <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,160px),1fr))] gap-3">
          {[
            ["Questions (24 hours)", String(log.today)],
            ["Questions (7 days)", String(log.week)],
            ["Members asking (7 days)", String(log.members)],
            ["Flagged answers", String(log.flagged)],
            ["Running on", status.provider ? `${status.provider === "gemini" ? "Google Gemini" : status.provider === "groq" ? "Groq" : "Claude"}` : "Off"],
            ["Questions per member per day", cfg.aiDailyQuestions ? String(cfg.aiDailyQuestions) : "Off"],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-col gap-0.5 rounded-lg bg-field p-3">
              <span className="text-xs text-muted">{k}</span>
              <span className="text-lg font-extrabold">{v}</span>
            </div>
          ))}
        </section>
        <form className="flex flex-wrap items-center gap-2" action="/admin/ai-chats">
          <input name="q" defaultValue={q} placeholder="Search questions, answers or members" className="h-10 min-w-0 flex-1 basis-60 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="flagged" value="1" defaultChecked={flaggedOnly} className="size-4 accent-orange" /> Flagged only
          </label>
          <button type="submit" className="h-10 rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue">
            Search
          </button>
          {(q || flaggedOnly) && (
            <Link href="/admin/ai-chats" prefetch={false} className="text-sm">
              Clear
            </Link>
          )}
        </form>
        <p className="m-0 text-xs text-muted">
          To switch the assistant off, set &quot;Ask Wealthora: questions per member per day&quot; to 0 in <Link href="/admin/settings">Settings</Link>.
        </p>
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        {log.rows.length === 0 ? (
          <p className="m-0 py-6 text-center text-sm text-muted">{q || flaggedOnly ? "Nothing matches." : "No questions yet."}</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {log.rows.map((r) => (
              <AiChatRow key={r.id} row={r} />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
