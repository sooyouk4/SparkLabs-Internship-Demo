"use client";

import { useState, type ReactNode } from "react";
import { CHART_COLORS, chartColorAt } from "@/lib/chart-colors";
import { formatUsageValue, type UsageValueFormat } from "@/lib/format-usage-value";
import RankedBars from "@/components/ranked-bars";

export { CHART_COLORS };

export type DonutValueFormat = UsageValueFormat;

const DENSE_LEGEND_FROM = 5;

export type DonutSize = "md" | "lg";

const SIZES: Record<DonutSize, { box: number; svg: number; stroke: number; hole: number }> = {
  md: { box: 128, svg: 128, stroke: 20, hole: 64 },
  lg: { box: 176, svg: 176, stroke: 26, hole: 92 },
};

const formatByKind = formatUsageValue;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const round = (n: number) => Number(n.toFixed(3));
  return { x: round(cx + r * Math.cos(rad)), y: round(cy + r * Math.sin(rad)) };
}

function pieWedgePath(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

export default function DonutChart({
  data,
  format,
  size = "md",
  shape = "donut",
  secondaryByLabel,
}: {
  data: { label: string; value: number }[];
  format: DonutValueFormat;
  size?: DonutSize;
  shape?: "donut" | "pie" | "bars";
  secondaryByLabel?: Record<string, ReactNode>;
}) {
  const base = SIZES[size];
  const SIZE =
    size === "lg" ? Math.min(360, Math.max(280, data.length * 40 + 16)) : base.box;
  const scale = SIZE / base.box;
  const STROKE = base.stroke * scale;
  const HOLE = base.hole * scale;
  const RADIUS = (SIZE - STROKE) / 2;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const total = data.reduce((sum, d) => sum + d.value, 0) || 1;

  if (shape === "bars") {
    return <RankedBars data={data} format={format} />;
  }

  const segments = data.map((d, i) => {
    const before = data.slice(0, i).reduce((sum, prev) => sum + prev.value, 0);
    const fraction = d.value / total;
    return {
      ...d,
      i,
      dash: fraction * CIRCUMFERENCE,
      offset: -((before / total) * CIRCUMFERENCE),
      startAngle: (before / total) * 360,
      endAngle: ((before + d.value) / total) * 360,
      pct: fraction * 100,
    };
  });

  const activeIndex = pinned ?? hovered;
  const denseLegend = segments.length >= DENSE_LEGEND_FROM;
  const legendSegments = [...segments].sort((a, b) => a.label.localeCompare(b.label, "ko"));
  const active = activeIndex !== null ? segments[activeIndex] ?? null : null;
  const isPie = shape === "pie";

  const sideLegend = size === "lg";

  const cardTopPct = (() => {
    if (!active) return 50;
    const mid = ((active.startAngle + active.endAngle) / 2) * (Math.PI / 180);
    return 50 - Math.cos(mid) * 32;
  })();

  const cardOnRight =
    !sideLegend &&
    active !== null &&
    Math.sin(((active.startAngle + active.endAngle) / 2) * (Math.PI / 180)) >= 0;

  return (
    <div className={sideLegend ? "flex items-center justify-center gap-8 w-full" : "flex flex-col items-center gap-6"}>
      <div className="relative shrink-0" style={{ width: SIZE, height: SIZE }}>
        {active && (
          <div
            style={{ top: `${cardTopPct}%` }}
            className={`pointer-events-none absolute z-20 -translate-y-1/2 w-[15rem] max-w-[60vw] rounded-lg bg-[var(--surface)] border border-[var(--border)] shadow-[var(--shadow-lg)] px-4 py-3 flex flex-col gap-2 ${
 cardOnRight ? "right-0 translate-x-[calc(100%+1.5rem)]" : "left-0 -translate-x-[calc(100%+0.75rem)]"
            }`}
          >
            <span className="flex items-center gap-2 text-md font-medium text-[var(--text-strong)]">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ background: chartColorAt(active.i) }}
              />
              <span className="min-w-0 break-words">{active.label}</span>
            </span>
            <span className="flex items-center justify-between gap-6 text-xs pt-1.5 border-t border-[var(--border)]">
              <span className="text-[var(--text-muted)] tabular-nums">{active.pct.toFixed(1)}%</span>
              <span className="font-medium tabular-nums text-[var(--text-strong)]">
                {formatByKind(active.value, format)}
              </span>
            </span>
            {secondaryByLabel?.[active.label] && (
              <span className="flex items-center justify-between gap-6 text-xs text-[var(--text-faint)]">
                <span>Tokens</span>
                <span className="tabular-nums">{secondaryByLabel[active.label]}</span>
              </span>
            )}
          </div>
        )}
        <svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className={isPie ? undefined : "-rotate-90"}
        >
          {data.length === 0 ? (
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill={isPie ? "none" : "none"}
              stroke="currentColor"
              className="text-[var(--border)]"
              strokeWidth={isPie ? 1 : STROKE}
            />
          ) : isPie ? (
            segments.map((s) =>
              s.endAngle - s.startAngle >= 359.99 ? (
                <circle
                  key={s.label}
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={SIZE / 2 - 2}
                  fill={chartColorAt(s.i)}
                  onMouseEnter={() => setHovered(s.i)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => setPinned((cur) => (cur === s.i ? null : s.i))}
                  className="cursor-pointer"
                />
              ) : (
              <path
                key={s.label}
                d={pieWedgePath(SIZE / 2, SIZE / 2, SIZE / 2 - 2, s.startAngle, s.endAngle)}
                fill={chartColorAt(s.i)}
                opacity={activeIndex === null || activeIndex === s.i ? 1 : 0.35}
                onMouseEnter={() => setHovered(s.i)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => setPinned((cur) => (cur === s.i ? null : s.i))}
                className="cursor-pointer transition-opacity duration-200"
                stroke="var(--surface)"
                strokeWidth={1.5}
              />
              )
            )
          ) : (
            segments.map((s) => (
              <circle
                key={s.label}
                cx={SIZE / 2}
                cy={SIZE / 2}
                r={RADIUS}
                fill="none"
                stroke={chartColorAt(s.i)}
                strokeWidth={activeIndex === s.i ? STROKE + 4 : STROKE}
                strokeDasharray={`${s.dash} ${CIRCUMFERENCE - s.dash}`}
                strokeDashoffset={s.offset}
                opacity={activeIndex === null || activeIndex === s.i ? 1 : 0.25}
                onMouseEnter={() => setHovered(s.i)}
                onMouseLeave={() => setHovered(null)}
                className="cursor-pointer transition-[opacity,fill] duration-150 ease-out"
                style={{
                  transformOrigin: "center",
                  strokeDasharray: `${s.dash} ${CIRCUMFERENCE - s.dash}`,
                  transition:
                      "stroke-dasharray 280ms var(--ease-out), stroke-width 150ms var(--ease-out), opacity 150ms var(--ease-out)",
                }}
              />
            ))
          )}
        </svg>
        {!isPie && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div
              className="rounded-full bg-[var(--surface)] flex items-center justify-center text-center leading-tight px-1"
              style={{ width: HOLE, height: HOLE }}
            >
              {active ? (
                <span className={`font-medium tabular-nums ${size === "lg" ? "text-sm" : "text-2xs"}`}>
                  {active.pct.toFixed(0)}%
                </span>
              ) : (
                <span className={`text-[var(--text-faint)] ${size === "lg" ? "text-xs" : "text-2xs"}`}>
                  {data.length} items
                </span>
              )}
            </div>
          </div>
        )}
      </div>
      <div
        className={
          sideLegend
            ? "flex flex-col gap-1 min-w-0 max-w-sm"
            : "flex flex-wrap justify-center gap-x-2 gap-y-2 min-w-0 max-w-full"
        }
      >
        {legendSegments.map((s) => {
          const color = chartColorAt(s.i);
          return (
            <button
              key={s.label}
              type="button"
              aria-pressed={pinned === s.i}
              onMouseEnter={() => setHovered(s.i)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => setPinned((cur) => (cur === s.i ? null : s.i))}
              className={`flex items-center gap-1.5 min-w-0 rounded-full px-2.5 py-1 text-left transition-colors hover:bg-[var(--surface-muted)] ${
 sideLegend ? "w-full" : ""
              } ${denseLegend ? "text-md" : size === "lg" ? "text-sm" : "text-xs"} ${
                activeIndex === s.i ? "ring-1 ring-inset ring-[var(--border-strong)]" : ""
              }`}
              style={{
                opacity: activeIndex === null || activeIndex === s.i ? 1 : 0.4,
              }}
            >
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: color }} />
              <span className="min-w-0 break-words text-[var(--text-strong)]" title={s.label}>
                {s.label}
              </span>
            </button>
          );
        })}
        {data.length === 0 && (
          <p className="text-sm text-[var(--text-faint)]">No data.</p>
        )}
      </div>
    </div>
  );
}
