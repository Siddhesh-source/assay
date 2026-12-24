import { Skeleton } from "@assay/ui";

/** Same shape as the populated page, so nothing jumps when data arrives. */
export default function OverviewLoading() {
  return (
    <div className="flex flex-col gap-10" role="status" aria-busy="true" aria-label="Loading overview">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-40" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-46 w-full rounded-card" />
        <Skeleton className="h-22 w-full rounded-card" />
      </div>
      <div className="border-t border-line">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex h-14 items-center gap-6 border-b border-line">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="ml-auto h-6 w-28" />
          </div>
        ))}
      </div>
    </div>
  );
}
