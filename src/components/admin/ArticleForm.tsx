"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createArticle, updateArticle, type ArticleFormState } from "@/app/actions/articles";
import { useFormAction } from "@/lib/useFormAction";

const input = "w-full rounded-lg border border-line bg-field px-3 py-2.5 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";

export type ArticleDefaults = { id?: string; title: string; summary: string; body: string; points: number; publishOn: string; status: "draft" | "published" };

/** Post a new article, or edit one. Members only ever read; every post comes through here. */
export function ArticleForm({ defaults, pointValue, today }: { defaults: ArticleDefaults; pointValue: number; today: string }) {
  const editing = !!defaults.id;
  const [state, onSubmit, pending] = useFormAction<ArticleFormState>(editing ? updateArticle : createArticle);
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (state?.success) {
      if (!editing) formRef.current?.reset();
      router.refresh();
    }
  }, [state, editing, router]);

  return (
    <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-4">
      {editing && <input type="hidden" name="id" value={defaults.id} />}
      {state?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
          {state.success}
        </p>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Title
        <input name="title" required minLength={4} maxLength={200} defaultValue={defaults.title} className={input} placeholder="e.g. How rental yield really works" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Short summary <span className="font-normal text-muted">(shown on the card)</span>
        <input name="summary" maxLength={400} defaultValue={defaults.summary} className={input} placeholder="One friendly sentence about what they will learn" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Article
        <textarea
          name="body"
          required
          minLength={200}
          maxLength={20000}
          rows={14}
          defaultValue={defaults.body}
          className={`${input} font-sans leading-relaxed`}
          placeholder={"Write the article here.\n\nLeave a blank line between paragraphs.\n\n## Start a line with ## for a heading\n\n- Start lines with a dash for a bullet list"}
        />
        <span className="text-xs font-normal text-muted">Plain text. Blank line = new paragraph · ## = heading · - = bullet. Members must spend real time reading, so write something worth reading.</span>
      </label>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-4">
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Points for reading
          <input name="points" type="number" min={1} max={100} step={1} required defaultValue={defaults.points} className={input} />
          <span className="text-xs font-normal text-muted">1 point = ₦{pointValue}. The default of 8 points pays ₦{8 * pointValue}.</span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Goes live on
          <input name="publishOn" type="date" required defaultValue={defaults.publishOn || today} className={input} />
          <span className="text-xs font-normal text-muted">Today = members see it right away. A later date schedules it.</span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Status
          <select name="status" defaultValue={defaults.status} className={input}>
            <option value="published">Published</option>
            <option value="draft">Draft (hidden)</option>
          </select>
        </label>
      </div>
      <button type="submit" disabled={pending} className="h-11 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Saving…" : editing ? "Save changes" : "Post article"}
      </button>
    </form>
  );
}
