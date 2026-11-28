import { Skeleton } from "@/components/ui/skeleton";
export default function LoadingEvents() {
  return (
    <div className="mx-auto max-w-[900px] space-y-4" aria-label="Loading events" aria-busy="true">
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-11 w-full" />
      {[0, 1, 2].map((item) => (
        <div key={item} className="rounded-card bg-surface border p-4">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="mt-3 h-4 w-1/2" />
          <Skeleton className="mt-3 h-6 w-40" />
        </div>
      ))}
    </div>
  );
}
