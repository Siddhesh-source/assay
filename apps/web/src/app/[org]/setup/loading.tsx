import { Skeleton } from "@assay/ui";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-180 flex-col gap-10" role="status" aria-busy="true" aria-label="Loading setup">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-11 w-80" />
        <Skeleton className="h-10 w-full max-w-xl" />
      </div>
      <div className="flex flex-col gap-4">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-36 w-full" />
        ))}
      </div>
    </div>
  );
}
