import { Skeleton } from "@assay/ui";

/** Same shape as the populated page, so nothing jumps when data arrives. */
export default function FindingsLoading() {
  return (
    <div className="flex flex-col gap-7" role="status" aria-busy="true" aria-label="Loading findings">
      <div className="flex items-end justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          <Skeleton className="h-8.5 w-40" />
          <Skeleton className="h-4 w-80" />
        </div>
        <Skeleton className="h-8 w-28" />
      </div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-panel">
        <div className="border-b border-line bg-band px-5 py-3">
          <Skeleton className="h-4 w-1/2" />
        </div>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex h-16 items-center gap-6 border-b border-line px-5 last:border-b-0">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-5 w-20" />
            <Skeleton className="ml-auto h-4 w-24" />
          </div>
        ))}
      </div>
      <Skeleton className="h-96 w-full rounded-card max-xl:hidden" />
      </div>
    </div>
  );
}
