import { Skeleton } from "@assay/ui";

export default function PortalLoading() {
  return (
    <div className="flex flex-col gap-8" role="status" aria-busy="true" aria-label="Loading">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8.5 w-48" />
        <Skeleton className="h-4 w-96" />
      </div>
      <div className="border-y border-line">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex h-12 items-center gap-6 border-b border-line px-3 last:border-b-0">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-4 w-80" />
          </div>
        ))}
      </div>
    </div>
  );
}
