import { Card, Skeleton } from "@assay/ui";

/** Same shape as the populated page, so nothing jumps when data arrives. */
export default function OverviewLoading() {
  return (
    <div className="flex flex-col gap-10" role="status" aria-busy="true" aria-label="Loading overview">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-15 w-64" />
        <Skeleton className="h-4 w-48" />
      </div>
      <Skeleton className="h-24 w-full rounded-card" />
      <div className="grid grid-cols-3 gap-6">
        {Array.from({ length: 3 }, (_, i) => (
          <Card key={i} className="flex items-center gap-4 px-6 py-5">
            <Skeleton className="size-16 rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </Card>
        ))}
      </div>
      <Card>
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex h-16 items-center gap-6 border-b border-line px-6 last:border-b-0">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="ml-auto h-4 w-24" />
            <Skeleton className="h-6 w-28" />
          </div>
        ))}
      </Card>
    </div>
  );
}
