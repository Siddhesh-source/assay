import { Card, Skeleton } from "@assay/ui";

/** Same shape as the populated page, so nothing jumps when data arrives. */
export default function QuestionnairesLoading() {
  return (
    <div className="flex flex-col gap-8" role="status" aria-busy="true" aria-label="Loading questionnaires">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8.5 w-56" />
        <Skeleton className="h-4 w-96" />
      </div>
      {Array.from({ length: 4 }, (_, i) => (
        <Card key={i} className="flex flex-col gap-3 p-5">
          <Skeleton className="h-5 w-120" />
          <Skeleton className="h-10 w-full" />
        </Card>
      ))}
    </div>
  );
}
