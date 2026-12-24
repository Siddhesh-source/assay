import { Skeleton } from "@assay/ui";

export default function OpsLoading() {
  return (
    <div className="flex flex-col gap-7" role="status" aria-busy="true" aria-label="Loading queues">
      <Skeleton className="h-8.5 w-32" />
      {[4, 3].map((rows, t) => (
        <div key={t} className="overflow-hidden rounded-card border border-line bg-surface shadow-panel">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="flex h-10 items-center gap-6 border-b border-line px-5 last:border-b-0">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="ml-auto h-4 w-48" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
