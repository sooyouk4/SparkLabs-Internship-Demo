import type { ReactNode } from "react";
import Card from "@/components/ui/Card";
import { formatUsageValueParts, type UsageValueFormat } from "@/lib/format-usage-value";

export default function UsageTotalSummary({
  items,
}: {
  items: {
    label: ReactNode;
    rows: { label: string; value: number }[];
    format: UsageValueFormat;
    note?: ReactNode;
  }[];
}) {
  const totals = items.map((it, i) => ({
    ...it,
    total: it.rows.reduce((sum, r) => sum + Math.max(0, r.value), 0),
    key: i,
  }));

  if (totals.length === 0) return null;

  return (
    <Card>
      <div className="flex flex-wrap gap-x-14 gap-y-6">
        {totals.map((it) => (
          <div key={it.key}>
            <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-faint)]">
              {it.label}
            </div>
            <div className="mt-2 text-[32px] leading-none font-semibold tracking-[-0.03em] tabular-nums text-[var(--text-strong)]">
              {formatUsageValueParts(it.total, it.format).number}
              {formatUsageValueParts(it.total, it.format).unit}
            </div>
            {it.note && <div className="mt-2 text-xs text-[var(--text-faint)]">{it.note}</div>}
          </div>
        ))}
      </div>
    </Card>
  );
}
