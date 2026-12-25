export function Skeleton({ className = '' }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-kb-surface/90 ${className}`}
    />
  );
}

export function ScoreboardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading scoreboard"
      className="grid gap-4 lg:grid-cols-3"
    >
      <div className="lg:col-span-2 rounded-2xl border border-kb-border bg-kb-card p-6 space-y-5">
        <div className="flex items-end justify-between gap-4">
          <div className="space-y-2.5">
            <Skeleton className="h-3 w-44" />
            <Skeleton className="h-14 w-44" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>
        <div className="grid gap-3 border-t border-kb-border pt-4 sm:grid-cols-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
      <div className="rounded-2xl border border-kb-border bg-kb-card p-6 space-y-3">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-2/3" />
      </div>
      <span className="sr-only">Loading scoreboard...</span>
    </div>
  );
}

export function CardListSkeleton({ count = 6 }) {
  return (
    <div
      role="status"
      aria-label="Loading items"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-kb-border bg-kb-card p-4 space-y-2.5"
        >
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-3 w-full" />
        </div>
      ))}
      <span className="sr-only">Loading content...</span>
    </div>
  );
}

export default Skeleton;
