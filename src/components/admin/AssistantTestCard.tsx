"use client";

import { useState, useTransition } from "react";
import { FaRobot } from "react-icons/fa6";
import { testAssistantAction } from "@/app/actions/together";

type Status = { provider: string | null; model: string | null; keys: { claude: boolean; gemini: boolean; groq: boolean } };
type Result = Awaited<ReturnType<typeof testAssistantAction>>;

/** Which AI powers Ask Wealthora, and a button that sends it a real test question. */
export function AssistantTestCard({ status }: { status: Status }) {
  const [res, setRes] = useState<Result | null>(null);
  const [pending, run] = useTransition();
  const key = (on: boolean, name: string) => (
    <span className={on ? "text-success" : "text-muted"}>
      {on ? "✓" : "–"} {name}
    </span>
  );
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <span className="flex items-center gap-2 text-sm font-bold">
        <FaRobot className="text-orange" aria-hidden /> Ask Wealthora (AI assistant)
      </span>
      <span className="text-sm">
        {status.provider ? (
          <>
            Connected to <strong>{status.provider === "gemini" ? "Google Gemini" : status.provider === "groq" ? "Groq" : "Claude"}</strong> · model {status.model}
          </>
        ) : (
          <span className="text-danger">No AI key found on the server. Add GEMINI_API_KEY in the server settings and redeploy.</span>
        )}
      </span>
      <span className="flex flex-wrap gap-4 text-xs">
        {key(status.keys.gemini, "GEMINI_API_KEY")}
        {key(status.keys.groq, "GROQ_API_KEY")}
        {key(status.keys.claude, "ANTHROPIC_API_KEY")}
      </span>
      <button
        type="button"
        disabled={pending || !status.provider}
        onClick={() => run(async () => setRes(await testAssistantAction()))}
        className="h-10 w-fit rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60"
      >
        {pending ? "Asking…" : "Send test question"}
      </button>
      {res && res.ok && (
        <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
          ✓ Working ({res.provider}, answered in {(res.ms / 1000).toFixed(1)}s): &ldquo;{res.reply}&rdquo;
        </p>
      )}
      {res && !res.ok && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">✗ {res.error}</p>}
    </div>
  );
}
