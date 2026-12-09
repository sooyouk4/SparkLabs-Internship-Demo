# Design pass: tokens, type, density, one chart

This pass follows the handoff order: tokens, then type, then density, then one chart, then micro-interactions. The scope is the shared shell and Home. BREAK-UI, a11y, REVIEW-ANIMATIONS and INTERACTIONS were already done, so this pass builds on them and doesn't repeat them.

## 1. Tokens

- The three `:root` blocks are now one light block and one dark block (`:root[data-theme="dark"]`) at the top of the CSS in `src/App.jsx`.
- The dead coral palette is gone:
  - every `rgba(255,92,92,…)`, `rgba(242,84,45,…)` and `rgba(255,138,61,…)` became `color-mix()` on `--accent` or `--danger`
  - the red-to-orange gradient became `--accent-fill`
- The old `--spark*` names still exist as aliases of the accent tokens, so components that use them didn't need editing.
- `--chart-1` is the single-series bar colour:
  - light: `#3B5BDB`
  - dark: `#7C92F3`
  - The dark accent step `#8EA2F7` failed the dataviz validator's lightness band against the dark surface. `#7C92F3` passes every check.

## 2. Type

The fonts are self-hosted from `public/fonts/` and preloaded, with `font-display: swap`. Their SIL OFL licences sit next to the files.

| Role | Family | Used for |
| --- | --- | --- |
| Display | Geist (variable) | Headings and the KPI figures |
| Body | Inter (variable) | Everything else. The `latin`, `latin-ext` and `vietnamese` subsets are split with `unicode-range`, so worst-case names render in the same face |
| Meta | Geist Mono | Counts in the navigation and ranks |

- **`tabular-nums` is scoped to numbers that line up:** table cells, counts, ranks, axis values, meeting times.
  - It isn't global, because Inter's tabular feature also widens hyphens: "To-do" and "mid-market" opened up.
  - Standalone KPI figures keep proportional digits, per the dataviz anti-pattern list.
- **Headings use weight 560 with slight negative tracking.** Small text never gets negative tracking.

## 3. Density (unslop)

| Before | After | Why |
| --- | --- | --- |
| Two stat cards, then four equal home cards (In progress, Completed, Upcoming, Registrations) | One strip of five figures sharing hairline dividers (`.mc-kpis`). In progress, Completed and Upcoming open Meetings | Five identical white cards read as a template, and the figures were spread over two rows of cards of different heights |
| Upcoming meetings listed inside a card | A titled section with hairline rows: pair on the left, time on the right in tabular figures | Rows scan faster than a card body, and a list doesn't need a card per item |
| To-do items as grey pills with gaps | The same items as rows on one surface with hairlines | Same content and order, one less layer of chrome |
| Registrations as name/number text pairs | The one chart on the page (below) | It was the only place on Home where a comparison was the point |
| Home capped at 1000px, so content sat in a narrow centre column at 1440 | Capped at 1240px, with the work (to-do, upcoming) and the chart side by side (`1.7fr / 1fr`) | Real app proportions. The chart sits beside the lists instead of below them |
| Sidebar 248px, 11px row padding | 224px, 8px row padding, 13.5px labels | Navigation should be the densest part of the app. Long division names truncate, with the full name in `title` |
| Card padding 20–24px | KPI cells 16/20px, rows 11/16px | Compact panels around 16px |

Narrow widths: the strip goes to 3 columns at 1100px and 2 at 640px. The two columns stack at 1000px.

## 4. Chart: Registrations by division (dataviz)

- **Form:** ranked horizontal bars, largest first, in one hue. The job is comparing parts, the category names are long, and there are at most about six divisions.
- **Marks:**
  - 10px bars (the cap is 24px) on a 1px baseline hairline
  - a 4px rounded data-end, square at the baseline
  - no gridlines, because every bar's value is printed at its tip
- **Text** uses the text tokens. The bar colour never colours text. There's no legend, because there is one series and the heading names it.
- **Hover:** each bar shows teams, projects and share of registrations. It uses the existing tooltip timing: 350ms on a cold hover, instant once one tip has been open. Hovering a bar also brightens it slightly.
- **Accessibility:**
  - The bars are `aria-hidden`.
  - A visually hidden `<table>` (division, teams, projects) carries the same figures for screen readers.
  - The tooltip only adds detail. Every count is printed on the chart and is in the table.
- **Validated:** `validate_palette.js` passes for `#3B5BDB` on `#FFFFFF` (light) and `#7C92F3` on `#171A21` (dark).
- **Stress test:**
  - At 1,000 rows the top bar reads "1,000" and a 4-team division keeps a 2px minimum bar.
  - Empty data shows "No teams registered yet".

## 5. Micro-interactions

These go on top of the rules in INTERACTIONS.md:

- **KPI cells that open Meetings** step to `--accent-tint` on hover (gated to fine pointers) and to `--elev2` while pressed. They don't scale, because a cell scaling inside a shared strip would break the hairline grid.
- **Rows** (to-do, upcoming) take a surface step on hover and press, with no scale, matching how rows already behave elsewhere.
- **Section links** ("Meetings →", "Team list →") change colour only, and the global button press scale is turned off for them.
- **Focus rings** are drawn inset (`outline-offset: -2px`) on cells and rows, because their containers clip overflow.
- All the new transitions are colour or filter only, at 150ms.

## Checks

- **Break-ui re-run** (`?data=` demo, worst, empty, one, huge at 1440, and worst at 390):
  - no page errors
  - no horizontal overflow
  - matching still returns 10 cards
- **Dark mode:** the fonts resolve to Geist for headings and figures and Inter for the body.
- **Interaction, checked in the browser:**
  - the bar tooltip reads "12 teams · 1 project · 75% of registrations"
  - Enter on a focused KPI cell opens Meetings
- **Lint and build:** lint has 0 errors (9 pre-existing warnings) and the build passes.
- **Not re-measured:** layout shift on Home after the new layout. The earlier fix (the first render reads the store) still applies, so the strip renders with its final values.
