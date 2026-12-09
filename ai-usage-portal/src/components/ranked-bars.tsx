"use client";

import { useState } from "react";
import { CHART_1 } from "@/lib/chart-colors";
import { formatUsageValue, type UsageValueFormat } from "@/lib/format-usage-value";

/**
 * A share, as a ranked list with bars.
 *
 * One measure across categories is one series, so there is one hue; rank is
 * carried by order and bar length, which is what a reader actually compares.
 * Every value is printed at the end of its own row, so no figure here depends
 * on telling two fills apart — which is also what answers the contrast warning
 * the colour validator raises on mid-tone fills.
 *
 * Long division and project names are why this is a list and not a pie: a name
 * can truncate with its full text in `title` without moving the geometry.
 */
export default function RankedBars({
  data,
  format,
  max = 8,
  caption,
}: {
  data: { label: string; value: number }[];
  format: UsageValueFormat;
  max?: number;
  /** Names the figures for anyone reading the hidden table instead. */
  caption?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);

  const sorted = [...data].sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, max);
  const tail = sorted.slice(max);
  // Past the cap the tail folds into one row rather than growing the list.
  const rows: { label: string; value: number }[] =
    tail.length > 0
      ? [
          ...head,
          { label: `Other (${tail.length})`, value: tail.reduce((s, d) => s + d.value, 0) },
        ]
      : head;

  const total = sorted.reduce((s, d) => s + d.value, 0);
  const peak = Math.max(...rows.map((r) => r.value), 0);

  if (rows.length === 0 || peak <= 0) {
    return <p className="text-[13px] text-[var(--text-faint)]">No data yet.</p>;
  }

  return (
    <div>
      <div className="flex flex-col" aria-hidden="true">
        {rows.map((r, i) => {
          const pct = total > 0 ? (r.value / total) * 100 : 0;
          const dim = hovered !== null && hovered !== i;
          return (
            <div
              key={r.label}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
              className="-mx-2 rounded-lg px-2 py-2 hover:bg-[var(--surface-muted)]"
              style={{
                opacity: dim ? 0.55 : 1,
                transition: "opacity 150ms var(--ease-out), background-color 150ms var(--ease-out)",
              }}
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-[13px] text-[var(--text-strong)]" title={r.label}>
                  {r.label}
                </span>
                <span className="u-meta shrink-0 whitespace-nowrap text-[12px] text-[var(--text-muted)]">
                  {formatUsageValue(r.value, format)}
                  <span className="text-[var(--text-faint)]"> · {pct < 1 ? "<1" : Math.round(pct)}%</span>
                </span>
              </div>
              <div className="mt-1.5 h-[9px] w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
                {/* The magnitude is a transform, not a width, so it never runs
                    layout. A bar keeps a visible minimum so a tiny share can
                    still be located on its row. */}
                <div
                  className="u-bar-fill h-full w-full rounded-full"
                  style={
                    {
                      background: CHART_1,
                      "--v": Math.max(0.015, r.value / peak),
                    } as React.CSSProperties
                  }
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* The same figures, for anyone not reading the bars. The wrapper is
          what hides them: `sr-only` on a table box is ignored and the table
          lays out at its content width. */}
      <div className="sr-only">
        <table>
        <caption>{caption ?? "Share by category"}</caption>
        <thead>
          <tr>
            <th scope="col">Category</th>
            <th scope="col">Value</th>
            <th scope="col">Share</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td>{formatUsageValue(r.value, format)}</td>
              <td>{total > 0 ? `${((r.value / total) * 100).toFixed(1)}%` : "0%"}</td>
            </tr>
          ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
