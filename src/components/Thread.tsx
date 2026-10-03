import type { Message } from "@/server/queries/support";
import { cn } from "@/components/ui/cn";

/** A support conversation, oldest first. Admin messages sit on the right. */
export function Thread({ messages }: { messages: Message[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {messages.map((m) => (
        <li key={m.id} className={cn("flex flex-col gap-1 rounded-lg px-4 py-3 text-sm", m.role === "admin" ? "bg-blue/10 sm:ml-10" : "bg-field sm:mr-10")}>
          <span className="text-xs font-semibold text-muted">
            {m.author} · {m.when}
          </span>
          <p className="m-0 whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
        </li>
      ))}
    </ul>
  );
}
