import type { ReactNode } from "react";
import HelpTip from "@/components/help-tip";

/**
 * One figure inside a {@link FigureStrip}: a label, the number, and a change
 * that says what it is measured against.
 *
 * Each figure is its own tile in the panel style. Nothing decorative goes in
 * here: no sparkline, no icon, no mini bar. A figure that needs a chart to be
 * understood belongs in the page's chart.
 */
export default function StatCard({
  label,
  value,
  sub,
  tip,
  subTone,
}: {
  label: string;
  value: ReactNode;
  /** The change, and what it compares to — e.g. "+1% vs last month". */
  sub?: ReactNode;
  tip?: ReactNode;
  subTone?: "accent" | "alarm";
}) {
  return (
    <div className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] px-6 py-5 min-w-0">
      <div className="flex items-center text-md text-[var(--text-muted)]">
        <span>{label}</span>
        {tip && <HelpTip text={tip} />}
      </div>
      {/* Standalone figures keep proportional digits; only columns that have to
          line up get tabular ones. */}
      <div className="u-figure text-xl leading-none mt-3 text-[var(--text-strong)]">{value}</div>
      {sub && (
        <div
          className={`text-xs mt-2 ${
            subTone === "alarm"
              ? "text-[var(--alarm)]"
              : subTone === "accent"
                ? "text-[var(--accent)]"
                : "text-[var(--text-muted)]"
          }`}
        >
          {sub}
        </div>
      )}
    </div>
  );
}
