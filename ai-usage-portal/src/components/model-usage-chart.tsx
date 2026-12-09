"use client";

import { useState } from "react";
import { CHART_COLORS, chartColorAt } from "@/lib/chart-colors";
import type { ModelUsageDatum } from "@/lib/usage-view";
import ChartTable from "@/components/ui/ChartTable";

export type UsageMetric = "usd" | "tokens";

const CHART_HEIGHT = 220;
const GRID_LINES = 4;
const OTHER_LABEL = "Other";
const OTHER_COLOR = "var(--text-dim)";

const PALETTE = CHART_COLORS;

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const fraction = value / 10 ** exponent;
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return niceFraction * 10 ** exponent;
}

function formatTokens(n: number) {
  return n.toLocaleString("en-US");
}

function formatUsd(n: number, digits = 2) {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export default function ModelUsageChart({
  data,
  metric = "tokens",
}: {
  data: ModelUsageDatum[];
  metric?: UsageMetric;
}) {
  const [hovered, setHovered] = useState<number | null>(null);

  const valueOf = (p: { usd: number; tokens: number } | undefined) => (metric === "usd" ? p?.usd ?? 0 : p?.tokens ?? 0);
  const formatValue = (n: number) => (metric === "usd" ? formatUsd(n) : formatTokens(n));

  const allModels = [...new Set(data.flatMap((d) => Object.keys(d.byModel)))];
  const totalByModel = new Map(allModels.map((m) => [m, data.reduce((sum, d) => sum + valueOf(d.byModel[m]), 0)]));

  const sortedByUsage = [...allModels].sort((a, b) => (totalByModel.get(b) ?? 0) - (totalByModel.get(a) ?? 0));
  const kept = sortedByUsage.slice(0, PALETTE.length);
  const folded = sortedByUsage.slice(PALETTE.length);

  const models = [...kept].sort((a, b) => a.localeCompare(b, "ko"));
  const colorByModel = new Map(models.map((m, i) => [m, chartColorAt(i)]));
  if (folded.length > 0) models.push(OTHER_LABEL);

  const chartData = data.map((d) => {
    const byModel: Record<string, { usd: number; tokens: number }> = {};
    for (const m of kept) byModel[m] = d.byModel[m] ?? { usd: 0, tokens: 0 };
    if (folded.length > 0) {
      byModel[OTHER_LABEL] = folded.reduce(
        (acc, m) => ({ usd: acc.usd + (d.byModel[m]?.usd ?? 0), tokens: acc.tokens + (d.byModel[m]?.tokens ?? 0) }),
        { usd: 0, tokens: 0 }
      );
    }
    return { date: d.date, byModel };
  });

  const totals = chartData.map((d) => Object.values(d.byModel).reduce((sum, p) => sum + valueOf(p), 0));
  const max = niceMax(Math.max(metric === "usd" ? 0.01 : 1, ...totals));

  if (data.length === 0 || models.length === 0) {
    return <p className="text-sm text-[var(--text-faint)]">Nothing has been uploaded yet.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2" style={{ height: CHART_HEIGHT }}>
        <div className="flex flex-col justify-between text-right pr-2 shrink-0" style={{ width: 64 }}>
          {Array.from({ length: GRID_LINES + 1 }).map((_, i) => {
            const v = (max * (GRID_LINES - i)) / GRID_LINES;
            return (
              <span key={i} className="text-[11px] text-black/35 dark:text-white/35 tabular-nums leading-none">
                {metric === "usd" ? formatUsd(v, v >= 10 ? 0 : 1) : formatTokens(Math.round(v))}
              </span>
            );
          })}
        </div>

        <div className="relative flex-1 flex items-end gap-1">
          <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
            {Array.from({ length: GRID_LINES + 1 }).map((_, i) => (
              <div key={i} className="border-t border-black/[0.06] dark:border-white/[0.08]" />
            ))}
          </div>

          {chartData.map((d, i) => {
            const total = totals[i];
            const barHeight = total > 0 ? Math.max(2, (total / max) * CHART_HEIGHT) : 0;
            return (
              <div
                key={d.date}
                className="relative flex-1 h-full flex flex-col items-center justify-end"
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
              >
                {hovered === i && (
                  <div
                    className={`absolute top-1/2 -translate-y-1/2 z-10 whitespace-nowrap max-w-[90vw] rounded-lg bg-white dark:bg-neutral-900 border border-[var(--border)] text-black dark:text-white text-xs px-4 py-3 shadow-xl flex flex-col gap-2 ${
 i > chartData.length / 2 ? "right-full mr-2" : "left-full ml-2"
                    }`}
                  >
                    <span className="font-medium text-[13px]">
                      {new Date(d.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </span>
                    <div className="flex flex-col gap-1.5">
                      {models
                        .filter((m) => valueOf(d.byModel[m]))
                        .sort((a, b) => valueOf(d.byModel[b]) - valueOf(d.byModel[a]))
                        .map((m) => (
                          <div key={m} className="flex items-center justify-between gap-6">
                            <span className="flex items-center gap-1.5 text-[var(--text-strong)]">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: m === OTHER_LABEL ? OTHER_COLOR : colorByModel.get(m) }}
                              />
                              {m}
                            </span>
                            <span className="font-medium tabular-nums">{formatValue(valueOf(d.byModel[m]))}</span>
                          </div>
                        ))}
                    </div>
                    <div className="flex items-center justify-between gap-6 pt-1.5 border-t border-[var(--border)]">
                      <span className="text-[var(--text-strong)]">Total</span>
                      <span className="font-medium tabular-nums">{formatValue(total)}</span>
                    </div>
                    {metric === "usd" && (
                      <div className="flex items-center justify-between gap-6 text-[var(--text-faint)]">
                        <span>Tokens</span>
                        <span className="tabular-nums">
                          {formatTokens(Object.values(d.byModel).reduce((sum, p) => sum + p.tokens, 0))}
                        </span>
                      </div>
                    )}
                  </div>
                )}
                <div className="w-full flex flex-col-reverse gap-[2px] rounded-t-md overflow-hidden" style={{ height: barHeight }}>
                  {models.map((m) => {
                    const v = valueOf(d.byModel[m]);
                    if (!v) return null;
                    return (
                      <div
                        key={m}
                        style={{
                          height: `${(v / total) * 100}%`,
                          backgroundColor: m === OTHER_LABEL ? OTHER_COLOR : colorByModel.get(m),
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex gap-1 pl-[72px]" aria-hidden="true">
        {chartData.map((d) => (
          <span
            key={d.date}
            className="flex-1 text-center text-[11px] text-[var(--text-faint)] whitespace-nowrap overflow-hidden"
          >
            {new Date(d.date).getDate()}
          </span>
        ))}
      </div>

      <div className="flex flex-wrap gap-4 pl-[72px]">
        {models.map((m) => (
          <div key={m} className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <span
              className="w-2.5 h-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: m === OTHER_LABEL ? OTHER_COLOR : colorByModel.get(m) }}
            />
            {m}
          </div>
        ))}
      </div>
      {folded.length > 0 && (
        <p className="text-[11px] text-[var(--text-faint)] pl-[72px] -mt-2">
          Other = {folded.join(", ")} — grouped together because usage is low
        </p>
      )}

      <ChartTable
        caption="Spend by day and model"
        columns={["Date", ...models]}
        rows={chartData.map((d) => [
          d.date,
          ...models.map((m) => formatUsd(Number(d.byModel?.[m] ?? 0))),
        ])}
      />
    </div>
  );
}
