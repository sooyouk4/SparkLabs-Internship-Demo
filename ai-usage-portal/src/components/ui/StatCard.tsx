import type { ReactNode } from "react";
import HelpTip from "@/components/help-tip";

/**
 * One figure inside a {@link FigureStrip}: a label, the number, and a change
 * that says what it is measured against.
 *
 * It no longer draws its own card. The strip owns the surface and the
 * hairlines, so a cell is just padding — which is what lets four of them sit in
 * a row without reading as four separate panels. Nothing decorative goes in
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
    <div className="bg-[var(--surface)] px-5 py-4">
      <div className="flex items-center text-[12px] text-[var(--text-faint)]">
        <span>{label}</span>
        {tip && <HelpTip text={tip} />}
      </div>
      {/* Standalone figures keep proportional digits; only columns that have to
          line up get tabular ones. */}
      <div className="u-figure text-[22px] leading-none mt-2 text-[var(--text-strong)]">{value}</div>
      {sub && (
        <div
          className={`text-[12px] mt-2 ${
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
