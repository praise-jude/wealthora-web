"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { isBuiltInPhoto } from "@/lib/data/photos";

export type PromoSlide = { tag: string; title: string; body: string; cta: string; href: string; image?: string };

/**
 * The sliding banner on the landing page. Each slide has a headline and one button, over a photo chosen in Admin → Content or,
 * when there is none, the built-in artwork passed in as `art`. It changes by itself every 7 seconds, pauses while the pointer or
 * keyboard focus is on it, and never moves for visitors who asked their device to reduce motion.
 */
export function PromoBanner({ slides, art }: { slides: PromoSlide[]; art: ReactNode }) {
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || slides.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setAt((i) => (i + 1) % slides.length), 7_000);
    return () => clearInterval(t);
  }, [paused, slides.length]);

  if (slides.length === 0) return null;
  return (
    <section
      aria-roledescription="carousel"
      aria-label="What's on at Wealthora Bet"
      className="relative isolate overflow-hidden rounded-2xl bg-black text-white shadow-card"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="relative min-h-[400px] sm:min-h-[clamp(260px,34vw,360px)]">
        {slides.map((s, i) => (
          <div
            key={s.title}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${slides.length}`}
            aria-hidden={i !== at}
            className={cn("absolute inset-0 flex items-end transition-opacity duration-700 motion-reduce:transition-none sm:items-center", i === at ? "opacity-100" : "pointer-events-none opacity-0")}
          >
            {s.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={s.image}
                alt=""
                loading={i === 0 ? "eager" : "lazy"}
                className={cn(
                  "absolute -z-10 object-cover",
                  // The site's own photos are smaller, so on wide screens they fill the right side instead of being stretched.
                  isBuiltInPhoto(s.image) ? "inset-0 size-full object-[50%_30%] sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[65%] sm:mask-[linear-gradient(to_right,transparent,black_35%)]" : "inset-0 size-full",
                )}
              />
            ) : (
              <div className="absolute inset-0 -z-10">{art}</div>
            )}
            {/* Darkens the left side so the words stay readable over any picture. */}
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/55 to-black/10 sm:bg-gradient-to-r sm:from-black/85 sm:via-black/55 sm:to-transparent" />
            <div className="flex max-w-[620px] flex-col gap-3 p-[clamp(20px,4vw,48px)] pb-14 sm:pb-[clamp(20px,4vw,48px)]">
              <span className="w-fit rounded-full bg-orange px-3 py-1 text-[11px] font-extrabold tracking-[.14em]">{s.tag}</span>
              <h2 className="m-0 text-[clamp(24px,3.4vw,40px)] font-extrabold leading-[1.1] text-balance">{s.title}</h2>
              <p className="m-0 max-w-[520px] text-[15px] leading-relaxed text-gray-200 text-pretty">{s.body}</p>
              <Link href={s.href} tabIndex={i === at ? 0 : -1} className="mt-1 inline-flex h-11 w-fit items-center rounded-full bg-orange px-6 text-[15px] font-bold text-white hover:bg-white hover:text-black">
                {s.cta}
              </Link>
            </div>
          </div>
        ))}
      </div>
      {slides.length > 1 && (
        <div className="absolute bottom-4 left-[clamp(20px,4vw,48px)] flex gap-2">
          {slides.map((s, i) => (
            <button
              key={s.title}
              type="button"
              aria-label={`Show slide ${i + 1}: ${s.title}`}
              aria-current={i === at ? "true" : undefined}
              onClick={() => setAt(i)}
              className={cn("h-2 rounded-full transition-all motion-reduce:transition-none", i === at ? "w-8 bg-orange" : "w-2 bg-white/50 hover:bg-white")}
            />
          ))}
        </div>
      )}
      <span className="absolute bottom-3.5 right-4 text-[11px] text-gray-300">18+ only. Bet responsibly.</span>
    </section>
  );
}
