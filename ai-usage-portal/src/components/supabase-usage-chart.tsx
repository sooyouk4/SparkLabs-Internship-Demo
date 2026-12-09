"use client";

import { useState } from "react";
import { seriesColor } from "@/lib/chart-colors";
import ChartTable from "@/components/ui/ChartTable";

export type SupabaseUsageDatum = {
  timestamp: string;
  auth: number;
  realtime: number;
  rest: number;
  storage: number;
};

const SERIES: { key: "rest" | "auth" | "realtime" | "storage"; label: string; color: string }[] = [
  { key: "rest", label: "REST", color: seriesColor(0) },
  { key: "auth", label: "Auth", color: seriesColor(1) },
  { key: "realtime", label: "Realtime", color: seriesColor(2) },
  { key: "storage", label: "Storage", color: seriesColor(3) },
];

const LEGEND_SERIES = [...SERIES].sort((a, b) => a.label.localeCompare(b.label, "ko"));

const CHART_HEIGHT = 180;
const GRID_LINES = 4;

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const fraction = value / 10 ** exponent;
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return niceFraction * 10 ** exponent;
}

export default function SupabaseUsageChart({ data }: { data: SupabaseUsageDatum[] }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const totals = data.map((d) => d.auth + d.realtime + d.rest + d.storage);
  const max = niceMax(Math.max(1, ...totals));

  if (data.length === 0) {
    return <p className="text-sm text-[var(--text-faint)]">No data.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2" style={{ height: CHART_HEIGHT }}>
        <div className="flex flex-col justify-between text-right pr-2 shrink-0" style={{ width: 52 }}>
          {Array.from({ length: GRID_LINES + 1 }).map((_, i) => (
            <span key={i} className="text-[11px] text-black/35 dark:text-white/35 tabular-nums leading-none">
              {Math.round((max * (GRID_LINES - i)) / GRID_LINES).toLocaleString("en-US")}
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
            const total = totals[i];
            const barHeight = total > 0 ? Math.max(2, (total / max) * CHART_HEIGHT) : 0;
            return (
              <div
                key={d.timestamp}
                className="relative flex-1 h-full flex flex-col items-center justify-end"
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
              >
                {hovered === i && (
                  <div className={`absolute top-1/2 -translate-y-1/2 z-10 whitespace-nowrap max-w-[90vw] rounded-lg u-tip-in bg-[var(--text-strong)] text-[var(--surface)] text-[12px] px-2.5 py-2 shadow-[var(--shadow-lg)] flex flex-col gap-1 ${
 i > data.length / 2 ? "right-full mr-2" : "left-full ml-2"
                  }`}>
                    <span className="font-medium">
                      {new Date(d.timestamp).toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                      })}
                    </span>
                    {LEGEND_SERIES.map((s) => (
                      <span key={s.key} className="flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                        {s.label}: {d[s.key].toLocaleString("en-US")}
                      </span>
                    ))}
                  </div>
                )}
                <div
                  className="w-full flex flex-col-reverse rounded-t-md overflow-hidden"
                  style={{ height: barHeight }}
                >
                  {SERIES.map((s) => {
                    const v = d[s.key];
                    if (!v) return null;
                    return <div key={s.key} style={{ height: `${(v / total) * 100}%`, backgroundColor: s.color }} />;
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex gap-2 pl-[60px]" aria-hidden="true">
        {data.map((d) => (
          <span
            key={d.timestamp}
            className="flex-1 text-center text-[11px] text-[var(--text-faint)] whitespace-nowrap"
          >
            {new Date(d.timestamp).toLocaleDateString("en-US", { month: "numeric", day: "numeric" })}
          </span>
        ))}
      </div>

      <div className="flex flex-wrap gap-4 pl-[60px]">
        {LEGEND_SERIES.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: s.color }} />
            {s.label}
          </div>
        ))}
      </div>

      <ChartTable
        caption="Supabase requests by day and service"
        columns={["Date", ...LEGEND_SERIES.map((s) => s.label)]}
        rows={data.map((d) => [
          new Date(d.timestamp).toISOString().slice(0, 10),
          ...LEGEND_SERIES.map((s) => Number(d[s.key] ?? 0).toLocaleString("en-US")),
        ])}
      />
    </div>
  );
}
