import type { ReactNode } from "react";

/**
 * A row of figures that share one surface and hairline dividers.
 *
 * Replaces the grid of identical white cards. Three or four cards of the same
 * width, each holding a label and a number, read as a template rather than as
 * a set of related figures; and with a gap between them the eye has to decide
 * whether they belong together. On one surface, divided by hairlines, they are
 * plainly one strip.
 *
 * The dividers are drawn with a negative-margin grid so they never double up at
 * a wrap, which is what a `divide-x` utility does once the row reflows.
 */
export default function FigureStrip({
  children,
  columns = 3,
  className = "",
}: {
  children: ReactNode;
  /** Columns at the widest breakpoint. Narrower widths step down on their own. */
  columns?: 2 | 3 | 4 | 5;
  className?: string;
}) {
  const wide = {
    2: "sm:grid-cols-2",
    3: "sm:grid-cols-2 lg:grid-cols-3",
    4: "sm:grid-cols-2 lg:grid-cols-4",
    5: "sm:grid-cols-3 lg:grid-cols-5",
  }[columns];

  return (
    <div
      className={`rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] overflow-hidden ${className}`}
    >
      <div className={`grid grid-cols-1 ${wide} gap-px bg-[var(--border)]`}>{children}</div>
    </div>
  );
}
