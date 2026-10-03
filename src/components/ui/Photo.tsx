"use client";

import { useState } from "react";
import { FaHouse } from "react-icons/fa6";
import { cn } from "./cn";

/**
 * A site photograph from /public/images. If the file isn't there yet (or fails to load) it shows a soft branded panel instead,
 * so layouts always look finished. Drop licensed photos into web/public/images/ using the names in public/images/README.txt.
 */
export function Photo({ name, alt, className, priority }: { name: string; alt: string; className?: string; priority?: boolean }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn("grid place-items-center overflow-hidden bg-[linear-gradient(135deg,#fff4e5_0%,#ffd8a3_55%,#eef0ff_130%)] text-orange/40", className)}
      >
        <FaHouse className="size-12" aria-hidden />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      // The file can fail before React hydrates (onError never fires then), so also check as soon as the element mounts.
      ref={(img) => {
        if (img && img.complete && img.naturalWidth === 0) setFailed(true);
      }}
      src={`/images/${name}`}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      onError={() => setFailed(true)}
      className={cn("h-full w-full object-cover", className)}
    />
  );
}
