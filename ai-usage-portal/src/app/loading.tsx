import { SkeletonPageHeader, SkeletonStatCard, SkeletonPanel, SkeletonBar } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <SkeletonPageHeader />
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] p-6">
        <SkeletonBar className="h-4 w-40 mb-3" />
        <SkeletonBar className="h-11 w-56" />
        <SkeletonBar className="h-4 w-28 mt-3" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SkeletonStatCard />
        <SkeletonStatCard />
        <SkeletonStatCard />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SkeletonPanel />
        <SkeletonPanel />
        <SkeletonPanel />
        <SkeletonPanel />
      </div>
    </div>
  );
}
