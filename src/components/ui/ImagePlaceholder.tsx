import Image from "next/image";
import { FaBuilding } from "react-icons/fa6";
import { cn } from "./cn";

/**
 * Property / hero photo. Renders the real image when `src` is provided (from object
 * storage — allow its host via NEXT_PUBLIC_MEDIA_HOST), otherwise a branded placeholder.
 */
export function PropertyImage({ src, alt, className, priority }: { src?: string; alt: string; className?: string; priority?: boolean }) {
  if (src) {
    return (
      <div className={cn("relative overflow-hidden", className)}>
        <Image src={src} alt={alt} fill sizes="(min-width: 1024px) 400px, 100vw" className="object-cover" priority={priority} />
      </div>
    );
  }
  return (
    <div
      role="img"
      aria-label={alt}
      className={cn(
        "grid place-items-center overflow-hidden bg-[linear-gradient(135deg,#dbe4ff_0%,#bcc9f5_60%,#ffd9a8_140%)] text-blue/40",
        className,
      )}
    >
      <FaBuilding className="size-14" aria-hidden />
    </div>
  );
}
