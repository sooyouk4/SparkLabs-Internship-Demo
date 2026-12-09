import type { ReactNode } from "react";

/**
 * The figures behind a chart, for anyone not reading the marks.
 *
 * A chart carries its meaning in geometry and colour, neither of which a screen
 * reader can relay, and colour alone is also what a colour-blind reader loses.
 * Every chart in the portal ships one of these: the same numbers, in reading
 * order, hidden from sight but not from the accessibility tree.
 */
export default function ChartTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: string[];
  /** One array per row; the first cell is the row's name. */
  rows: ReactNode[][];
}) {
  if (rows.length === 0) return null;
  return (
    // The wrapper is what hides this, not the table: `sr-only` on a
    // `display: table` box is ignored, and the table lays out at its content
    // width — which is how these first showed up as horizontal overflow.
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i}>
              {cells.map((cell, j) =>
                j === 0 ? (
                  <th key={j} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={j}>{cell}</td>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
