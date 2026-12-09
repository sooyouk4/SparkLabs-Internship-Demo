"use client";

import { useState } from "react";
import { CHART_1 } from "@/lib/chart-colors";
import ChartTable from "@/components/ui/ChartTable";

export type VercelCostDatum = { date: string; costUsd: number };

const CHART_HEIGHT = 180;
const GRID_LINES = 4;
const BAR_COLOR = CHART_1;

function formatUsd(n: number) {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const fraction = value / 10 ** exponent;
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return niceFraction * 10 ** exponent;
}

export default function VercelCostChart({ data }: { data: VercelCostDatum[] }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const max = niceMax(Math.max(0.01, ...data.map((d) => d.costUsd)));

  if (data.length === 0) {
    return <p className="text-sm text-[var(--text-faint)]">No data.</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2" style={{ height: CHART_HEIGHT }}>
        <div className="flex flex-col justify-between text-right pr-2 shrink-0" style={{ width: 52 }}>
          {Array.from({ length: GRID_LINES + 1 }).map((_, i) => (
            <span key={i} className="text-[11px] text-black/35 dark:text-white/35 tabular-nums leading-none">
              ${((max * (GRID_LINES - i)) / GRID_LINES).toFixed(2)}
            </span>
          ))}
        </div>

        <div className="relative flex-1 flex items-end gap-2">
          <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
            {Array.from({ length: GRID_LINES + 1 }).map((_, i) => (
              <div key={i} className="border-t border-black/[0.06] dark:border-white/[0.08]" />
            ))}
          </div>

          {data.map((d, i) => {
            const barHeight = d.costUsd > 0 ? Math.max(2, (d.costUsd / max) * CHART_HEIGHT) : 0;
            return (
              <div
                key={d.date}
                className="relative flex-1 h-full flex flex-col items-center justify-end"
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
              >
                {hovered === i && (
                  <div className={`absolute top-1/2 -translate-y-1/2 z-10 whitespace-nowrap max-w-[90vw] rounded-lg u-tip-in bg-[var(--text-strong)] text-[var(--surface)] text-[12px] px-2.5 py-2 shadow-[var(--shadow-lg)] flex flex-col gap-0.5 ${
 i > data.length / 2 ? "right-full mr-2" : "left-full ml-2"
                  }`}>
                    <span className="font-medium">
                      {new Date(d.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </span>
                    <span>{formatUsd(d.costUsd)}</span>
                  </div>
                )}
                <div className="w-full rounded-t-md overflow-hidden" style={{ height: barHeight }}>
                  <div className="w-full h-full" style={{ backgroundColor: BAR_COLOR }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex gap-2 pl-[60px]" aria-hidden="true">
        {data.map((d) => (
          <span key={d.date} className="flex-1 text-center text-[11px] text-[var(--text-faint)] whitespace-nowrap">
            {new Date(d.date).toLocaleDateString("en-US", { month: "numeric", day: "numeric" })}
          </span>
        ))}
      </div>

      <ChartTable
        caption="Vercel cost by day"
        columns={["Date", "Cost"]}
        rows={data.map((d) => [d.date, formatUsd(d.costUsd)])}
      />
    </div>
  );
}
