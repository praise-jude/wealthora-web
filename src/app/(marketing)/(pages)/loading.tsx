import { Skeleton } from "@/components/ui/Skeleton";

/** Shown at once while a public page loads, so a tap always answers straight away. */
export default function MarketingLoading() {
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-[clamp(20px,4vw,80px)] py-[clamp(32px,6vw,64px)]" role="status" aria-label="Loading">
      <Skeleton className="h-10 w-2/3 max-w-[520px]" />
      <Skeleton className="h-5 w-full max-w-[720px]" />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-4">
        <Skeleton className="h-[180px]" />
        <Skeleton className="h-[180px]" />
        <Skeleton className="h-[180px]" />
      </div>
      <Skeleton className="h-[260px]" />
    </div>
  );
}
