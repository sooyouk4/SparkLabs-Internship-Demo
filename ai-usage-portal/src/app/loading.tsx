import { SkeletonPageHeader, SkeletonStatCard, SkeletonPanel, SkeletonBar } from "@/components/ui/Skeleton";
import FigureStrip from "@/components/ui/FigureStrip";

export default function Loading() {
  return (
    <div className="flex flex-col gap-6">
      <SkeletonPageHeader />
      <div className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] p-6">
        <SkeletonBar className="h-4 w-40 mb-3" />
        <SkeletonBar className="h-11 w-56" />
        <SkeletonBar className="h-4 w-28 mt-3" />
      </div>
      <FigureStrip columns={3}>
        <SkeletonStatCard />
        <SkeletonStatCard />
        <SkeletonStatCard />
      </FigureStrip>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SkeletonPanel />
        <SkeletonPanel />
        <SkeletonPanel />
        <SkeletonPanel />
      </div>
    </div>
  );
}
