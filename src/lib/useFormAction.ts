"use client";

import { startTransition, useActionState, type FormEvent } from "react";

/**
 * Like useActionState, but the form is NOT cleared after submit.
 * React 19 resets every <form action> after the action finishes (even when it returned an error), which wipes what the
 * person typed. Submitting through onSubmit keeps their input so they can fix a typo and resubmit. Reset the form
 * yourself on success (form.reset()).
 */
export function useFormAction<S>(action: (prev: S | undefined, form: FormData) => Promise<S>) {
  const [state, dispatch, pending] = useActionState<S | undefined, FormData>(action, undefined);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => dispatch(data));
  };
  return [state, onSubmit, pending] as const;
}
