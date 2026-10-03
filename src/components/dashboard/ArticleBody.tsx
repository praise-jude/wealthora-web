import type { ReactNode } from "react";

/**
 * Renders an article written as plain text: blank line = new paragraph, "## " = heading, lines starting "- " = bullet list.
 * Nothing is interpreted as HTML, so a post can never inject markup or scripts.
 */
export function ArticleBody({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const out: ReactNode[] = [];
  blocks.forEach((block, i) => {
    if (block.startsWith("## ")) {
      out.push(
        <h2 key={i} className="m-0 mt-4 text-xl font-bold text-ink">
          {block.slice(3)}
        </h2>,
      );
    } else if (block.split("\n").every((l) => l.trimStart().startsWith("- "))) {
      out.push(
        <ul key={i} className="m-0 flex list-disc flex-col gap-1.5 pl-6 text-body">
          {block.split("\n").map((l, j) => (
            <li key={j}>{l.trimStart().slice(2)}</li>
          ))}
        </ul>,
      );
    } else {
      out.push(
        <p key={i} className="m-0 text-[17px] leading-[1.75] text-body">
          {block}
        </p>,
      );
    }
  });
  return <div className="flex flex-col gap-4">{out}</div>;
}
