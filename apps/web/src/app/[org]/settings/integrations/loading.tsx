import { Skeleton } from "@assay/ui";

export default function IntegrationsLoading() {
  return (
    <div className="flex flex-col gap-8" role="status" aria-busy="true" aria-label="Loading integrations">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8.5 w-48" />
        <Skeleton className="h-4 w-96" />
      </div>
      <div className="flex flex-col gap-4 py-2">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-8 w-80" />
      </div>
      <div className="border-y border-line">
        {Array.from({ length: 2 }, (_, i) => (
          <div key={i} className="flex h-12 items-center gap-6 border-b border-line px-3 last:border-b-0">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-5 w-20" />
            <Skeleton className="ml-auto h-4 w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}
