"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Email links that Cloudflare leaves alone. Cloudflare's "Email Address Obfuscation" rewrites every plain mailto: link and
 * email address in the page into /cdn-cgi/l/email-protection, which site checkers report as a broken link (404).
 * So the page is sent with a normal link to the Help page, and the mailto: address is put in once the page has loaded.
 */
export function EmailLink({ email, query = "", className, children }: { email: string; query?: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.href = `mailto:${email}${query}`;
  }, [email, query]);
  return (
    <a ref={ref} href="/help" className={className}>
      {children}
    </a>
  );
}

/** An email address shown as text, split so Cloudflare doesn't replace it with "[email protected]". */
export function EmailText({ email }: { email: string }) {
  const at = email.indexOf("@");
  if (at < 0) return <>{email}</>;
  return (
    <>
      {email.slice(0, at)}
      <span>@</span>
      {email.slice(at + 1)}
    </>
  );
}
