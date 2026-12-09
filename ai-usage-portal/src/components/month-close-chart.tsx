import { CHART_1 } from "@/lib/chart-colors";

export type MonthCloseChartProps = {
  /** Cumulative spend in dollars, one entry per elapsed day, starting at day 1. */
  actual: number[];
  /** Days in the billing month. */
  daysInMonth: number;
  /** Where the current run rate lands at month end. */
  forecast: number;
  /** Last month's final total, the line this month is measured against. */
  previousTotal: number | null;
  /** The billing period, e.g. 2026-12. */
  period: string;
};

const W = 760;
const H = 220;
const PAD = { top: 16, right: 16, bottom: 28, left: 56 };

const fmtUsd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/**
 * Cumulative API spend across the billing month.
 *
 * This is the one chart on the dashboard, and it answers the question the
 * screen exists for: is this month going to land above or below the last one?
 *
 * Solid line — what has actually been spent, day by day.
 * Dashed continuation — the same run rate carried to month end.
 * Horizontal rule — last month's final total.
 *
 * The accent is spent on the forecast alone, because that is the only mark
 * anyone makes a decision from. The actual line is ink, the reference is a
 * hairline, and the grid is quiet.
 */
export default function MonthCloseChart({
  actual,
  daysInMonth,
  forecast,
  previousTotal,
  period,
}: MonthCloseChartProps) {
  if (actual.length === 0 || actual[actual.length - 1] <= 0) {
    return (
      <p className="py-10 text-center text-[13px] text-[var(--text-faint)]">
        No API spend recorded for {period} yet. The line starts once the first
        provider record is synced.
      </p>
    );
  }

  const accent = CHART_1;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;

  const ceiling = Math.max(forecast, previousTotal ?? 0, ...actual) * 1.12 || 1;
  const x = (day: number) => PAD.left + ((day - 1) / Math.max(1, daysInMonth - 1)) * innerW;
  const y = (v: number) => PAD.top + innerH - (v / ceiling) * innerH;

  const actualPts = actual.map((v, i) => [x(i + 1), y(v)] as const);
  const actualPath = actualPts
    .map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`)
    .join(" ");
  const [lastX, lastY] = actualPts[actualPts.length - 1];
  const endX = x(daysInMonth);
  const endY = y(forecast);
  // When the forecast lands within a label's height of last month's line, drop
  // the label below the point instead of stacking the two on top of each other.
  const prevY = previousTotal ? y(previousTotal) : null;
  const forecastLabelY =
    prevY !== null && Math.abs(prevY - endY) < 16 ? endY + 20 : endY - 12;

  // Four gridlines read a level without turning the chart into a table.
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * ceiling);

  const caption = `Cumulative API spend for ${period}. ${fmtUsd(
    actual[actual.length - 1]
  )} over ${actual.length} of ${daysInMonth} days, forecast ${fmtUsd(forecast)} at month end${
    previousTotal ? `, against ${fmtUsd(previousTotal)} last month` : ""
  }.`;

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={caption}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
            <text
              x={PAD.left - 10}
              y={y(t) + 4}
              textAnchor="end"
              className="fill-[var(--text-faint)] font-mono"
              fontSize={11}
            >
              {i === 0 ? "$0" : fmtUsd(t)}
            </text>
          </g>
        ))}

        {previousTotal !== null && previousTotal > 0 && (
          <>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(previousTotal)}
              y2={y(previousTotal)}
              stroke="var(--text-faint)"
              strokeWidth={1}
              strokeDasharray="2 3"
            />
            <text
              x={PAD.left + 6}
              y={y(previousTotal) - 7}
              className="fill-[var(--text-muted)]"
              fontSize={11}
            >
              Last month {fmtUsd(previousTotal)}
            </text>
          </>
        )}

        {/* The run rate carried forward. Dashed, because it has not happened. */}
        <line
          x1={lastX}
          y1={lastY}
          x2={endX}
          y2={endY}
          stroke={accent}
          strokeWidth={1.5}
          strokeDasharray="4 4"
          strokeLinecap="round"
        />

        <path
          d={actualPath}
          fill="none"
          stroke="var(--text-strong)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <circle cx={lastX} cy={lastY} r={3} fill="var(--text-strong)" />
        <circle cx={endX} cy={endY} r={4} fill={accent} />
        <text x={endX} y={forecastLabelY} textAnchor="end" className="font-medium" fill={accent} fontSize={13}>
          {fmtUsd(forecast)}
        </text>

        <text x={PAD.left} y={H - 8} className="fill-[var(--text-faint)] font-mono" fontSize={11}>
          {period}-01
        </text>
        <text
          x={lastX}
          y={H - 8}
          textAnchor="middle"
          className="fill-[var(--text-muted)] font-mono"
          fontSize={11}
        >
          day {actual.length}
        </text>
        <text
          x={W - PAD.right}
          y={H - 8}
          textAnchor="end"
          className="fill-[var(--text-faint)] font-mono"
          fontSize={11}
        >
          {period}-{String(daysInMonth).padStart(2, "0")}
        </text>
      </svg>
    </figure>
  );
}
