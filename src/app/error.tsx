"use client";

import Link from "next/link";
import { useEffect } from "react";
import { FaTriangleExclamation } from "react-icons/fa6";
import { Button } from "@/components/ui/Button";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    // TODO: report to your error tracker (Sentry, etc.)
    console.error(error);
  }, [error]);

  return (
    <div className="grid min-h-[60dvh] place-items-center px-5 py-16 text-center">
      <div className="flex max-w-md flex-col items-center gap-4">
        <div className="grid size-12 place-items-center rounded-lg bg-danger-tint text-xl text-danger" aria-hidden>
          <FaTriangleExclamation />
        </div>
        <h1 className="m-0 text-2xl font-extrabold">Something went wrong</h1>
        <p className="m-0 leading-relaxed text-body">
          We couldn&apos;t load this page. Your funds and balances are not affected. Please try again.
        </p>
        {error.digest && <p className="m-0 font-mono text-xs text-muted">Reference: {error.digest}</p>}
        <div className="flex flex-wrap justify-center gap-3">
          <Button onClick={() => retry()}>Try again</Button>
          <Link href="/" className="inline-flex h-11 items-center px-4 font-semibold">
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}
