import type { ReactNode } from "react";
import Badge from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import HelpTip from "@/components/help-tip";

export function UsageSection({
  title,
  hint,
  tip,
  source,
  children,
}: {
  title: string;
  hint: string;
  tip?: ReactNode;
  source?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <h2 className="flex items-center gap-1 text-sm font-medium text-[var(--text-strong)]">
          {title}
          {tip && <HelpTip text={tip} />}
        </h2>
        <span className="text-xs text-[var(--text-faint)]">{hint}</span>
        {source && <span className="ml-auto">{source}</span>}
      </div>
      {children}
    </section>
  );
}

export function SyncBadge({ label }: { label: ReactNode }) {
  return (
    <Badge tone="success">
      Synced{label ? <> · {label}</> : null}
    </Badge>
  );
}

export function CsvBadge({ month }: { month: string }) {
  return <Badge tone="neutral">CSV · {month}</Badge>;
}

export function EmptyBlock({ what, how }: { what: string; how?: ReactNode }) {
  return (
    <Card>
      <p className="text-sm text-[var(--text-muted)]">No {what} yet.</p>
      {how && <p className="text-xs text-[var(--text-faint)] mt-2 leading-relaxed">{how}</p>}
    </Card>
  );
}
