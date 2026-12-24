import { Card, Proof, Skeleton } from "@assay/ui";

/** Same shape as the populated page, so nothing jumps when data arrives. */
export default function OverviewLoading() {
  return (
    <div className="flex flex-col gap-7" role="status" aria-busy="true" aria-label="Loading overview">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8.5 w-72" />
        <Skeleton className="h-5 w-44" />
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        <Card className="grid overflow-hidden lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] xl:col-span-2">
          <div className="flex flex-col gap-4 p-5 sm:p-7">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-10 w-96" />
            <Skeleton className="h-12 w-full max-w-130" />
            <Skeleton className="mt-20 h-10 w-64" />
          </div>
          <Proof className="flex flex-col gap-3 p-5 sm:p-7">
            {["w-40", "w-72", "w-64", "w-68", "w-60", "w-72"].map((width, i) => (
              <Skeleton key={i} className={`h-4 ${width}`} />
            ))}
          </Proof>
        </Card>
        <Card className="flex flex-col gap-5 p-5 sm:p-7">
          <Skeleton className="h-24 w-full" />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-5 w-full" />
          ))}
        </Card>
        <Card className="flex flex-col gap-5 p-6">
          <Skeleton className="h-5 w-40" />
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </Card>
      </div>
    </div>
  );
}
