export function SkeletonBar({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-[var(--surface-muted)] ${className}`} />;
}

export function SkeletonStatCard() {
  return (
    <div className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] p-6">
      <SkeletonBar className="h-3.5 w-24 mb-3" />
      <SkeletonBar className="h-8 w-32" />
      <SkeletonBar className="h-3 w-20 mt-3" />
    </div>
  );
}

export function SkeletonTable({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] overflow-hidden">
      <div className="h-11 bg-[var(--surface-muted)]" />
      <div className="divide-y divide-[var(--border)]">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3.5">
            <SkeletonBar className="h-4 w-24" />
            <SkeletonBar className="h-4 w-32" />
            <SkeletonBar className="h-4 w-16 ml-auto" />
            <SkeletonBar className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function SkeletonPanel() {
  return (
    <div className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] p-5">
      <SkeletonBar className="h-4 w-40 mb-4" />
      <div className="flex items-center gap-6">
        <div className="w-32 h-32 rounded-full animate-pulse bg-[var(--surface-muted)] shrink-0" />
        <div className="flex flex-col gap-2 flex-1">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonBar key={i} className="h-4 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function SkeletonPageHeader() {
  return (
    <div>
      <SkeletonBar className="h-7 w-48 mb-2" />
      <SkeletonBar className="h-4 w-72" />
    </div>
  );
}

export function DefaultPageSkeleton({
  statCards = 3,
  tableRows,
  panels,
}: {
  statCards?: number;
  tableRows?: number;
  panels?: number;
}) {
  return (
    <div className="flex flex-col gap-6">
      <SkeletonPageHeader />
      {statCards > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {Array.from({ length: statCards }).map((_, i) => (
            <SkeletonStatCard key={i} />
          ))}
        </div>
      )}
      {tableRows !== undefined && <SkeletonTable rows={tableRows} />}
      {panels !== undefined && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {Array.from({ length: panels }).map((_, i) => (
            <SkeletonPanel key={i} />
          ))}
        </div>
      )}
    </div>
  );
}
