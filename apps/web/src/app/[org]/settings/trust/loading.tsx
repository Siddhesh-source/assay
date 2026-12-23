import { Card, Skeleton } from "@assay/ui";

export default function TrustSettingsLoading() {
  return (
    <div className="flex flex-col gap-8" role="status" aria-busy="true" aria-label="Loading trust page settings">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8.5 w-40" />
        <Skeleton className="h-4 w-96" />
      </div>
      <Card className="flex flex-col gap-4 p-5">
        <Skeleton className="h-5 w-60" />
        <Skeleton className="h-8 w-120" />
        <Skeleton className="h-20 w-full" />
      </Card>
    </div>
  );
}
