/**
 * Chart colour.
 *
 * Two jobs, two answers.
 *
 * **One series** — spend over a month, deployments per day, cost per provider —
 * uses `--chart-1`, the accent. There is nothing to tell apart, so a second hue
 * would only invite the eye to look for a meaning that is not there.
 *
 * **Several series** — a model breakdown, a stacked provider bar — uses the
 * fixed order below. The order is the safety mechanism, not decoration: a model
 * keeps the same slot from one chart to the next, and a filter that removes a
 * series never repaints the ones that remain. Slot 1 is the product accent;
 * slots 2–6 come from the dataviz reference theme.
 *
 * Both orderings were run through the dataviz validator:
 *
 *   light  on #FFFFFF — lightness, chroma, CVD ΔE 11.8, normal-vision ΔE 20.5: pass
 *   dark   on #171A21 — lightness, chroma, CVD ΔE 10.1, normal-vision ΔE 21.1: pass
 *
 * Light mode returns a contrast warning on the mid-tone slots, which is
 * answered the way the skill requires rather than by re-stepping the hues:
 * every chart prints its values as text and carries a visually hidden table, so
 * no figure depends on telling two fills apart.
 */

export const CHART_SERIES_LIGHT = [
  "#3b5bdb", // 1 — the product accent
  "#f47230", // 2 — orange
  "#00b894", // 3 — aqua
  "#f2a600", // 4 — yellow
  "#ee7fac", // 5 — magenta
  "#008a17", // 6 — green
];

export const CHART_SERIES_DARK = [
  "#7c92f3",
  "#e76624",
  "#00a888",
  "#d28e05",
  "#e24d8b",
  "#0aac23",
];

/**
 * Server components cannot read the colour scheme, so a series colour is
 * emitted as a `light-dark()` pair and resolved by the browser. Both values
 * come from the validated orderings above, at the same slot.
 */
export function seriesColor(index: number): string {
  const i = index % CHART_SERIES_LIGHT.length;
  return `light-dark(${CHART_SERIES_LIGHT[i]}, ${CHART_SERIES_DARK[i]})`;
}

/** The single-series colour. */
export const CHART_1 = "var(--chart-1)";

/**
 * Past the sixth slot a chart has more series than anyone can tell apart. The
 * callers that can group a tail into "Other" do; this keeps the remainder
 * legible for the ones that cannot, by walking the same fixed order rather
 * than inventing hues.
 */
export function chartColorAt(index: number): string {
  return seriesColor(index);
}

/** Kept for call sites that index the array directly. */
export const CHART_COLORS = CHART_SERIES_LIGHT;
