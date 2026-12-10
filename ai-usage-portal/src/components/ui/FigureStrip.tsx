import type { ReactNode } from "react";

/**
 * A row of figures: one tile per figure, each a panel on the canvas, with an
 * even gap between them. The tiles share the panel radius and shadow, so the
 * row reads as one set without a shared box around it.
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
    <div className={`grid grid-cols-1 ${wide} gap-4 ${className}`}>{children}</div>
  );
}
