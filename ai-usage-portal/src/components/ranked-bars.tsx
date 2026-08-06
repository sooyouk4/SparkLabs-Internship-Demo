"use client";

import { useEffect, useState } from "react";
import { chartColorAt } from "@/lib/chart-colors";
import { formatUsageValue, type UsageValueFormat } from "@/lib/format-usage-value";

export default function RankedBars({
  data,
  format,
  max = 8,
}: {
  data: { label: string; value: number }[];
  format: UsageValueFormat;
  max?: number;
}) {
  const [shown, setShown] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const sorted = [...data].sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, max);
  const tail = sorted.slice(max);
  const rows: { label: string; value: number; otherCount?: number }[] =
    tail.length > 0
      ? [...head, { label: `Other (${tail.length})`, value: tail.reduce((s, d) => s + d.value, 0), otherCount: tail.length }]
      : head;

  const total = sorted.reduce((s, d) => s + d.value, 0);
  const peak = Math.max(...rows.map((r) => r.value), 0);

  if (rows.length === 0 || peak <= 0) {
    return <p className="text-sm text-[var(--text-faint)]">No data.</p>;
  }

  return (
    <div className="flex flex-col">
      {rows.map((r, i) => {
        const color = chartColorAt(i);
        const pct = total > 0 ? (r.value / total) * 100 : 0;
        const dim = hovered !== null && hovered !== i;
        return (
          <div
            key={r.label}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
            className="group -mx-2 rounded-lg px-2 py-2 transition-colors hover:bg-[var(--surface-muted)]"
            style={{ opacity: dim ? 0.45 : 1, transition: "opacity .15s ease-out, background-color .15s ease-out" }}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span
                className="min-w-0 truncate text-[13px] text-[var(--text-strong)]"
                title={r.label}
              >
                {r.otherCount != null ? <>Other ({r.otherCount})</> : r.label}
              </span>
              <span className="shrink-0 whitespace-nowrap text-[13px] tabular-nums text-[var(--text-muted)]">
                {formatUsageValue(r.value, format)}
                <span className="text-[var(--text-faint)]"> · {pct < 1 ? "<1" : Math.round(pct)}%</span>
              </span>
            </div>
            <div className="mt-1.5 h-[9px] w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
              <div
                className="h-full rounded-full origin-left"
                style={{
                  width: `${Math.max(1.5, (r.value / peak) * 100)}%`,
                  background: color,
                  transform: shown ? "scaleX(1)" : "scaleX(0)",
                  transition: `transform .55s cubic-bezier(.2,.8,.2,1) ${i * 60}ms`,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
