"use client";

import { useRouter } from "next/navigation";
import { FaGlobe } from "react-icons/fa6";
import { LANG_COOKIE, LANGS, type Lang } from "@/lib/i18n";

/** Language picker for the public pages. Remembers the choice for a year. */
export function LanguageSwitch({ current, label }: { current: Lang; label: string }) {
  const router = useRouter();
  return (
    <label className="relative flex items-center text-sm text-white">
      <FaGlobe className="pointer-events-none absolute left-2.5 text-gray-400" aria-hidden />
      <span className="sr-only">{label}</span>
      <select
        value={current}
        onChange={(e) => {
          document.cookie = `${LANG_COOKIE}=${e.target.value}; path=/; max-age=31536000; samesite=lax`;
          router.refresh();
        }}
        className="h-9 appearance-none rounded-lg border border-white/20 bg-black pl-8 pr-3 text-sm text-white focus:border-orange focus:outline-none"
      >
        {LANGS.map((l) => (
          <option key={l.code} value={l.code}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}
