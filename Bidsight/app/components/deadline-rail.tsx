"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DashboardRow } from "@/lib/types";
import { dday, fmtMoney, gradeOf, tenderName } from "./ui";
import { useExit } from "./use-exit";

/**
 * The one chart on this screen.
 *
 * Everything else here is chrome. A work queue carries two facts per row that
 * nothing else in the product has — **how good is it** and **when does it
 * shut** — and they were spread across six tinted chips per card, so neither
 * read. The rail puts them on one axis: position is the closing date, height
 * is the score.
 *
 * What it is for: seeing, without reading a row, whether the tenders worth
 * bidding on are the ones about to close. That is the question the product
 * exists to answer and the list cannot show it.
 *
 * Colour lives here and almost nowhere else on the screen. The accent marks
 * what you would actually bid on, so a glance says "the strong ones are three
 * weeks out, nothing good shuts this week" — or the opposite, which is the
 * moment you drop everything.
 */

/** Days of runway shown. Past this, a deadline is not yet urgent. */
const HORIZON = 28;
const PLOT = 108;
/** The week that forces a decision. */
const URGENT = 7;
/** Gap between two marks that share a closing date. */
const GUTTER = 2;
/**
 * The most marks drawn for one closing date.
 *
 * A day's slice of the plot is roughly a twenty-eighth of its width — about
 * twenty pixels at a typical size. Spreading every tender that shares a date
 * around that point pushed bars off the end of the chart and gave the page a
 * horizontal scrollbar once a feed got large. Beyond this many, the strongest
 * are drawn and the rest are counted in the caption; the table below lists
 * all of them.
 */
const MAX_PER_DAY = 5;
/**
 * How long a pointer must rest on a mark before the first tooltip appears.
 *
 * The delay exists so that sweeping across the chart does not fire six
 * tooltips. Once one has been shown, moving to the next mark shows it at once:
 * by then the reader is reading tooltips, and making them wait again feels
 * like the chart is lagging. The group goes cold after a short gap.
 */
const TIP_DELAY = 350;
const TIP_COOLDOWN = 600;

type Mark = {
  row: DashboardRow;
  /** False when the day was too crowded to draw this one. */
  drawn: boolean;
  days: number;
  ratio: number;
  /** Position within the group of marks sharing this closing date. */
  slot: number;
  /** How many marks share it. */
  slots: number;
};

/**
 * Bar width, chosen from how crowded the busiest day is. Public bodies publish
 * in batches and several tenders routinely close on the same date, so the bars
 * narrow to stand side by side rather than stacking on one pixel.
 */
function barWidth(maxPerDay: number): number {
  if (maxPerDay >= 6) return 3;
  if (maxPerDay >= 4) return 4;
  if (maxPerDay >= 2) return 6;
  return 8;
}

export default function DeadlineRail({ rows }: { rows: DashboardRow[] }) {
  const grouped = useMemo(() => {
    const found: { row: DashboardRow; days: number; ratio: number }[] = [];
    for (const r of rows) {
      const d = dday(r.closes_at);
      if (d === null || d < 0 || d > HORIZON) continue;
      if (r.total === null || !r.max_possible) continue;
      found.push({ row: r, days: d, ratio: r.total / r.max_possible });
    }

    // Group by closing date, strongest first inside each group so the accent is
    // never hidden behind a weak neighbour, then hand each mark its slot.
    const byDay = new Map<number, typeof found>();
    for (const m of found) {
      const g = byDay.get(m.days);
      if (g) g.push(m);
      else byDay.set(m.days, [m]);
    }
    const out: Mark[] = [];
    let hidden = 0;
    for (const group of byDay.values()) {
      group.sort((a, b) => b.ratio - a.ratio);
      const drawn = Math.min(group.length, MAX_PER_DAY);
      hidden += group.length - drawn;
      group.forEach((m, i) =>
        out.push({ ...m, slot: Math.min(i, drawn - 1), slots: drawn, drawn: i < drawn }),
      );
    }
    out.sort((a, b) => a.days - b.days || b.ratio - a.ratio);
    return { all: out, hidden };
  }, [rows]);

  const { all: marks, hidden } = grouped;
  const [tip, setTip] = useState<{ mark: Mark; left: number; top: number } | null>(null);
  /*
   * Open is separate from content. Clearing `tip` on the way out would empty
   * the tooltip on the frame the exit starts, so it would fade an empty box;
   * the content stays until the next mark replaces it.
   */
  const [tipOpen, setTipOpen] = useState(false);
  // 100ms is the `depart` duration `.animate-emerge` uses on the way out.
  const { render: shown, state: tipState } = useExit(tipOpen, 100);
  // Warm while the reader is moving between marks; cold again after a pause.
  const warm = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cooling = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (cooling.current) clearTimeout(cooling.current);
    },
    [],
  );

  function show(mark: Mark, el: HTMLElement) {
    if (cooling.current) clearTimeout(cooling.current);
    const left = el.offsetLeft;
    const top = el.offsetTop;
    const reveal = () => {
      warm.current = true;
      setTip({ mark, left, top });
      setTipOpen(true);
    };
    if (warm.current) reveal();
    else {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(reveal, TIP_DELAY);
    }
  }

  function hide() {
    if (timer.current) clearTimeout(timer.current);
    setTipOpen(false);
    if (cooling.current) clearTimeout(cooling.current);
    cooling.current = setTimeout(() => (warm.current = false), TIP_COOLDOWN);
  }

  if (marks.length === 0) return null;

  const widest = marks.reduce((n, m) => Math.max(n, m.slots), 1);
  const bw = barWidth(widest);
  const urgent = marks.filter((m) => m.days <= URGENT);
  const worthBidding = marks.filter((m) => m.ratio >= 0.7);
  const both = urgent.filter((m) => m.ratio >= 0.7).length;

  return (
    <section className="mb-4 panel px-5 pb-3 pt-4">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-[16px] text-ink-900">Score against closing date</h2>
        <p className="text-[13px] text-ink-500">
          {marks.length} open in the next four weeks · {worthBidding.length} scored recommend or
          better
          {both > 0 ? (
            <>
              {" · "}
              <span className="text-brand-700">{both} of those close within a week</span>
            </>
          ) : (
            <> · none of those close within a week</>
          )}
          {hidden > 0 && <> · {hidden} more share a closing date than the chart can draw</>}
        </p>
      </div>

      <div className="relative" style={{ height: PLOT + 42 }}>
        {/* The week that forces a decision, as a region rather than a colour on
            every mark inside it. */}
        <span
          aria-hidden
          className="absolute left-0 top-0 rounded-md bg-ink-50"
          style={{ width: `${(URGENT / HORIZON) * 100}%`, height: PLOT }}
        />
        {[7, 14, 21].map((d) => (
          <span
            key={d}
            aria-hidden
            className="absolute top-0 w-px bg-ink-100"
            style={{ left: `${(d / HORIZON) * 100}%`, height: PLOT }}
          />
        ))}
        <span
          aria-hidden
          className="absolute left-0 w-full border-t border-ink-200"
          style={{ top: PLOT }}
        />

        {marks.map(({ row, days, ratio, slot, slots, drawn }) => {
          if (!drawn) return null;
          // The accent is for what you would bid on. Position already says how
          // soon it shuts, so the colour does not have to say it twice.
          const lead = ratio >= 0.7;
          const h = Math.max(10, ratio * PLOT);
          // Spread the group around its date rather than on it. At the two
          // ends the spread would reach past the axis, so the group leans
          // inward instead — including the bar's own half-width, since every
          // mark is centred on its date.
          const half = ((slots - 1) / 2) * (bw + GUTTER);
          const bias =
            days === 0 ? half + bw / 2 : days === HORIZON ? -half - bw / 2 : 0;
          const nudge = (slot - (slots - 1) / 2) * (bw + GUTTER) + bias;
          return (
            <span
              key={row.id}
              aria-hidden
              className="absolute -translate-x-1/2"
              style={{
                left: `calc(${(days / HORIZON) * 100}% + ${nudge}px)`,
                top: PLOT - h,
                height: h,
              }}
              onMouseEnter={(e) =>
                show(
                  { row, days, ratio, slot, slots, drawn },
                  e.currentTarget as HTMLElement,
                )
              }
              onMouseLeave={hide}
            >
              {/* The figure only fits when the date holds a single tender. In a
                  group the bars carry the comparison and the tooltip the
                  number. */}
              {slots === 1 && (
                <span
                  className="figure tnum absolute -top-5 left-1/2 -translate-x-1/2 text-[12px]"
                  style={{ color: lead ? "var(--color-brand-700)" : "var(--color-ink-500)" }}
                >
                  {row.total}
                </span>
              )}
              <span
                className="block h-full rounded-[2px]"
                style={{
                  width: bw,
                  background: lead ? "var(--color-brand-600)" : "var(--color-ink-300)",
                }}
              />
              {/* The pointer target. A three-pixel bar is not something a
                  hand can land on, so each mark owns a transparent column
                  that runs the height of the plot. */}
              <span
                className="absolute left-1/2 -translate-x-1/2"
                style={{
                  width: Math.max(bw + GUTTER, 14),
                  top: h - PLOT,
                  height: PLOT,
                }}
              />
            </span>
          );
        })}

        {[0, 7, 14, 21, 28].map((d) => (
          <span
            key={d}
            className="tnum absolute text-[12px] text-ink-500"
            style={{
              left: `${(d / HORIZON) * 100}%`,
              top: PLOT + 8,
              transform:
                d === 0 ? "none" : d === HORIZON ? "translateX(-100%)" : "translateX(-50%)",
            }}
          >
            {d === 0 ? "today" : `${d}d`}
          </span>
        ))}

        <span
          className="absolute text-[12px] text-ink-500"
          style={{ left: 0, top: PLOT + 26 }}
          aria-hidden
        >
          shaded: closes within a week
        </span>

        {/* One tooltip, moved rather than mounted per mark. It is hidden from
            the accessibility tree: the table below already carries the
            figures, and the budget it adds is on the row itself. */}
        {shown && tip && (
          <span
            aria-hidden
            data-state={tipState}
            className="animate-emerge pointer-events-none absolute z-20 w-[208px] origin-bottom rounded-lg border border-ink-200 bg-surface px-3 py-2 shadow-[var(--shadow-pop)]"
            style={{
              left: Math.min(Math.max(tip.left - 104, 0), Math.max(0, PLOT * 8)),
              top: Math.max(0, tip.top - 64),
            }}
          >
            <span className="block text-[12px] leading-snug text-ink-900">
              {tenderName(tip.mark.row.title)}
            </span>
            <span className="mt-1 block text-[12px] text-ink-500">
              <span className="figure tnum text-ink-900">
                {tip.mark.row.total}
              </span>
              /{tip.mark.row.max_possible} ·{" "}
              {fmtMoney(
                tip.mark.row.budget_estimate ??
                  tip.mark.row.budget_amount ??
                  tip.mark.row.estimated_price,
              )}{" "}
              · closes in {tip.mark.days} day{tip.mark.days === 1 ? "" : "s"}
            </span>
          </span>
        )}
      </div>

      {/*
        The same figures as a table, for a screen reader. The marks above are
        hidden from the tree: six unlabelled spans read as noise, and every
        value drawn on the chart is here. The tooltip only adds the budget.
      */}
      {/* The wrapper is what clips. `sr-only` on the table itself does not
          hold it: a table box sizes to its content whatever width it is
          given, and at 375px it stretched the document to 860px. */}
      <div className="sr-only">
        <table>
          <caption>Open tenders by score and closing date</caption>
          <thead>
            <tr>
              <th scope="col">Tender</th>
              <th scope="col">Score</th>
              <th scope="col">Grade</th>
              <th scope="col">Closes in</th>
            </tr>
          </thead>
          <tbody>
            {marks.map(({ row, days }) => (
              <tr key={row.id}>
                <th scope="row">{tenderName(row.title)}</th>
                <td>
                  {row.total} of {row.max_possible}
                </td>
                <td>{gradeOf(row.total, row.max_possible).label}</td>
                <td>
                  {days} day{days === 1 ? "" : "s"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
