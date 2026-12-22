import { Skeleton } from "@/components/ui/skeleton";

/** Shown at once while a page loads: the shape of a page, so a tap always feels answered. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="טוען">
      <Skeleton className="h-4 w-24 rounded bg-rule/70" />
      <Skeleton className="mt-3 h-11 w-56 rounded-lg bg-rule/70" />
      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <Skeleton className="h-14" />
          <Skeleton className="h-40" />
          <Skeleton className="h-28" />
        </div>
        <div className="hidden space-y-4 lg:block">
          <Skeleton className="h-24" />
          <Skeleton className="h-48" />
        </div>
      </div>
    </div>
  );
}
