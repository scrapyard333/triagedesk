export function DetailSkeleton() {
  return (
    <div
      className="mx-auto max-w-3xl space-y-6"
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="h-5 w-32 animate-pulse rounded bg-surface-2" />
      <div className="h-10 w-2/3 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-40 animate-pulse rounded-card bg-surface-2" />
      <div className="h-56 animate-pulse rounded-card bg-surface-2" />
    </div>
  );
}
