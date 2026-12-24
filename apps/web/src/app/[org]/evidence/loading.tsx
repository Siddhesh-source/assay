import { Skeleton } from "@assay/ui";

/** Same shape as the populated page, so nothing jumps when data arrives. */
export default function EvidenceLoading() {
  return (
    <div className="flex flex-col gap-8" role="status" aria-busy="true" aria-label="Loading evidence">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8.5 w-40" />
        <Skeleton className="h-4 w-96" />
      </div>
      <div className="grid items-start gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="flex flex-col gap-6">
          <div className="flex gap-3">
            {["w-36", "w-72", "w-40", "w-40"].map((width, i) => (
              <Skeleton key={i} className={`h-14 ${width}`} />
            ))}
          </div>
          <div className="border-y border-line">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex h-12 items-center gap-6 border-b border-line px-3 last:border-b-0">
                <Skeleton className="h-4 w-10" />
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-4 w-64" />
                <Skeleton className="h-5 w-16" />
                <Skeleton className="ml-auto h-5 w-24" />
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-3 py-2">
          <Skeleton className="h-5 w-20" />
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
