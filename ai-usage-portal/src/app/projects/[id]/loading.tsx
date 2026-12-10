import { SkeletonPageHeader, SkeletonBar } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <SkeletonPageHeader />
      <div className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] p-6 flex flex-col gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4">
            <SkeletonBar className="h-3.5 w-24 shrink-0" />
            <SkeletonBar className="h-3.5 flex-1" />
          </div>
        ))}
      </div>
    </div>
  );
}
