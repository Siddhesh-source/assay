import { Skeleton } from "@assay/ui";

/** Same shape as the populated page, so nothing jumps when data arrives. */
export default function PoliciesLoading() {
  return (
    <div className="flex flex-col gap-7" role="status" aria-busy="true" aria-label="Loading policies">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8.5 w-40" />
        <Skeleton className="h-4 w-96" />
      </div>
      <Skeleton className="h-36 w-full" />
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-panel">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="flex h-14 items-center gap-6 border-b border-line px-5 last:border-b-0">
            <Skeleton className="h-4 w-72" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-5 w-24" />
            <Skeleton className="ml-auto h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
