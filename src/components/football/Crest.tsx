/** A club badge or competition emblem from football-data.org (allowed in the page's image policy), or a neutral dot. */
export function Crest({ src, size = 20 }: { src: string | null; size?: number }) {
  if (!src) return <span aria-hidden className="inline-block flex-none rounded-full bg-line" style={{ width: size, height: size }} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={size} height={size} loading="lazy" className="flex-none object-contain" style={{ width: size, height: size }} />;
}
