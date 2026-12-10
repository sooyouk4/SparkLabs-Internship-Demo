"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useExit } from "./use-exit";

/** The six scoring criteria, in the same order as the review sheet. */
export const AXES = [
  { key: "score_deadline", label: "Submission window", short: "Window", rationale: "Submission window" },
  { key: "score_budget", label: "Contract value", short: "Value", rationale: "Contract value" },
  { key: "score_staff", label: "Dedicated headcount", short: "Staff", rationale: "Dedicated headcount" },
  { key: "score_onsite", label: "On-site requirement", short: "On-site", rationale: "On-site requirement" },
  { key: "score_track", label: "Track record", short: "Record", rationale: "Track record" },
  { key: "score_overall", label: "Overall", short: "Overall", rationale: "Overall" },
] as const;

export const STATUS_OPTIONS = [
  { value: "pending", label: "Not reviewed" },
  { value: "go", label: "Go" },
  { value: "skip", label: "Skip" },
];

export const RESULT_OPTIONS = [
  "",
  "Proposal in preparation",
  "Proposal submitted",
  "Lost at presentation",
  "Lost at final stage",
  "Contract stage",
  "Won",
];

/**
 * What to call a tender that arrived without a title. A notice can reach the
 * feed with an empty name field, and the heading line simply vanished, which
 * read as a broken row rather than as missing data. The reference number is
 * on the row either way, so the tender is still identifiable.
 */
export function tenderName(title: string | null | undefined) {
  const t = (title ?? "").trim();
  return t || "Untitled tender";
}

/* ── Formatting ───────────────────────────────────────────── */

export function fmtDate(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function fmtDateFull(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function fmtMoney(n: number | null) {
  if (!n) return "—";
  // The scale ran out at a million, so a billion-dollar framework printed as
  // "$1000M" — four digits where every other figure on the row has three.
  if (n >= 1_000_000_000) {
    const b = n / 1_000_000_000;
    return `$${b >= 10 ? Math.round(b) : b.toFixed(1)}B`;
  }
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return `$${m >= 10 ? Math.round(m) : m.toFixed(1)}M`;
  }
  if (n >= 1_000) return `$${Math.round(n / 1_000).toLocaleString("en-US")}K`;
  return `$${n.toLocaleString("en-US")}`;
}

export function dday(iso: string | null): number | null {
  if (!iso) return null;
  const MS = 86_400_000;
  const day = (d: Date) => Math.floor(d.getTime() / MS);
  return day(new Date(iso)) - day(new Date());
}

/* ── Colour (1:1 with the score scale in globals.css) ─────── */

type Tone = { solid: string; tint: string; text: string };

/** 0–5 to a colour. Null means "not scored", so grey rather than a colour. */
export function scoreTone(v: number | null): Tone {
  if (v === null)
    return { solid: "var(--color-s0)", tint: "var(--color-s0-tint)", text: "var(--color-s0-text)" };
  const k = v >= 5 ? 5 : v >= 4 ? 4 : v >= 3 ? 3 : v >= 2 ? 2 : 1;
  return {
    solid: `var(--color-s${k})`,
    tint: `var(--color-s${k}-tint)`,
    text: `var(--color-s${k}-text)`,
  };
}

/** Total to a grade — reusing the score scale rather than inventing colours. */
export function gradeOf(total: number | null, max: number | null) {
  if (total === null || !max)
    return { label: "Not screened", step: 0 as 0 | 1 | 2 | 3 | 5, tone: scoreTone(null) };
  const pct = total / max;
  if (pct >= 0.85) return { label: "Strong recommend", step: 5 as const, tone: scoreTone(5) };
  if (pct >= 0.7) return { label: "Recommend", step: 4 as const, tone: scoreTone(4) };
  if (pct >= 0.5) return { label: "Worth reviewing", step: 3 as const, tone: scoreTone(3) };
  return { label: "Not recommended", step: 1 as const, tone: scoreTone(1) };
}

export function urgencyTone(d: number | null) {
  if (d === null || d < 0) return scoreTone(null);
  if (d <= 3) return scoreTone(1);
  if (d <= 7) return scoreTone(3);
  return scoreTone(null);
}

/* ── Score visuals ────────────────────────────────────────── */

/**
 * The score, as a number.
 *
 * It was a coloured progress ring. The ring drew the same fact three times —
 * the arc length, the ring colour and the digits all said "28 of 30" — and
 * the colour was the loudest thing on a row whose grade is already written
 * in the heading above it. A figure and its denominator say it once.
 *
 * The name and props are unchanged so the six call sites keep aligning their
 * column; `size` now sets the cell's width rather than a circle's diameter.
 */
export function ScoreRing({
  total,
  max,
  size = 54,
}: {
  total: number | null;
  max: number | null;
  size?: number;
}) {
  return (
    <div
      className="flex shrink-0 items-baseline leading-none"
      style={{ width: size }}
    >
      {total === null ? (
        <span className="text-[13px] text-ink-500">&ndash;</span>
      ) : (
        <>
          <span className="figure tnum text-[17px] text-ink-900">{total}</span>
          <span className="tnum text-[12px] text-ink-500">/{max}</span>
        </>
      )}
    </div>
  );
}

/**
 * The six-criterion scorecard.
 *
 * This began as a 6×5 bar meter. At this size 4 and 5 were indistinguishable
 * and an unscored criterion looked broken rather than absent. Being read
 * correctly matters more, so it uses the same number chips as the table view —
 * with the side benefit that switching views shows the same thing.
 */
export function ScoreMeter({ row }: { row: Record<string, unknown> }) {
  return (
    <div className="flex gap-1">
      {AXES.map((a) => {
        const v = row[a.key] as number | null;
        // Numbers, not a chart. Six tinted chips put colour on the chrome;
        // six mini bar groups put a second chart on every card and competed
        // with the deadline rail. The ring already says how good the tender
        // is — this says where it loses points, and only that.
        const weak = v !== null && v <= 2;
        return (
          <div
            key={a.key}
            className="flex w-[48px] flex-col items-center gap-0.5"
            title={`${a.label}: ${v === null ? "not scored" : `${v} of 5`}`}
          >
            <span className="text-[12px] leading-none text-ink-500">{a.short}</span>
            <span
              className="tnum text-[14px] leading-none"
              style={{
                color: v === null
                  ? "var(--color-ink-300)"
                  : weak
                    ? "var(--color-brand-700)"
                    : "var(--color-ink-800)",
                fontWeight: weak ? 600 : 400,
              }}
            >
              {v === null ? "–" : v}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function ScorePill({ value }: { value: number | null }) {
  // Same reasoning as ScoreMeter: the figure, not a colour field. A weak
  // criterion is the only one worth marking, and it gets the accent.
  const weak = value !== null && value <= 2;
  return (
    <span
      className="tnum inline-flex h-6 w-6 items-center justify-center rounded-md text-[12px]"
      style={{
        background: value === null ? "transparent" : "var(--color-ink-50)",
        color: value === null
          ? "var(--color-ink-300)"
          : weak
            ? "var(--color-brand-700)"
            : "var(--color-ink-700)",
        fontWeight: weak ? 600 : 400,
      }}
    >
      {value === null ? "–" : value}
    </span>
  );
}

/* ── Small parts ──────────────────────────────────────────── */

/**
 * Labels come in three kinds, one look each.
 *
 * Eleven styles used to share a row, so the eye had to read all of them to
 * find the two that mattered. The kinds are:
 *
 * - **signal** — why this is in front of you. Carries weight.
 * - **attribute** — what the thing is. Quiet, never competes.
 * - **status** — where it stands. A dot and a word, never a filled or bordered
 *   chip: a status that looks like a button invites a click that does nothing.
 */
export function Badge({
  children,
  kind = "attribute",
  tone,
}: {
  children: ReactNode;
  kind?: "signal" | "attribute" | "status";
  /** Only for `status`: the colour of the dot. Defaults to the faint step. */
  tone?: string;
}) {
  if (kind === "status") {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] leading-none text-ink-600">
        <span
          aria-hidden
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ background: tone ?? "var(--color-ink-500)" }}
        />
        {children}
      </span>
    );
  }
  const cls =
    kind === "signal" ? "bg-ink-900 text-on-solid" : "border border-ink-200 bg-surface text-ink-600";
  return (
    // Badges are short labels and must never wrap — "Public body" was
    // splitting across two lines in narrow table columns.
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md px-1.5 py-0.5 text-[12px] leading-none ${cls}`}
    >
      {children}
    </span>
  );
}

/** Days until the tender closes. */
export function DdayChip({ iso }: { iso: string | null }) {
  const d = dday(iso);
  if (d === null) return <span className="text-[12px] text-ink-500">No closing date</span>;
  if (d < 0)
    return (
      <span className="rounded-md bg-ink-100 px-1.5 py-0.5 text-[12px] leading-none text-ink-500">
        Closed
      </span>
    );

  const urgent = d <= 3;
  const soon = d <= 7;
  const tone = urgencyTone(d);
  return (
    <span
      className="tnum rounded-md px-1.5 py-0.5 text-[12px] leading-none"
      style={
        urgent
          ? { background: tone.solid, color: "var(--color-on-solid)" }
          : soon
            ? { background: tone.tint, color: tone.text }
            : { background: "var(--color-ink-100)", color: "var(--color-ink-500)" }
      }
    >
      {d}d
    </span>
  );
}

export function Select({
  value,
  onChange,
  options,
  className = "",
  accent = false,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
  accent?: boolean;
  ariaLabel?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <select
        value={value}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        className={`h-8 w-full cursor-pointer appearance-none rounded-lg border pl-2.5 pr-7 text-[12px] transition-colors
          ${
            accent
              ? "border-brand-200 bg-brand-50 text-brand-700 hover:border-brand-500"
              : "border-ink-200 bg-surface text-ink-700 hover:border-ink-300"
          }`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <svg
        className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500"
        viewBox="0 0 12 12"
        fill="none"
      >
        <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-[12px] text-ink-500">{label}</div>
      <div className="prose-body text-[13px] text-ink-800">{children}</div>
    </div>
  );
}

/**
 * The explanation marker.
 *
 * ── Why it is built this way ──────────────────────────────
 *
 * 1) The native `title` tooltip is not used. It waits a second to appear and
 *    gives no sign that an explanation exists, so nobody finds it.
 *
 * 2) **Hover does not open it.** The first version did, and because the tender
 *    card is a Tailwind `group`, pointing anywhere on the card fired the
 *    bubble. It opens on click now — only when meant, and it works the same way
 *    with a finger.
 *
 * 3) The bubble is drawn at the top of the document with `createPortal`. Cards
 *    set `overflow-hidden`, so drawing it inside one clips the text. Position
 *    is computed from the marker and clamped inside the viewport.
 */
export function Help({ text, wide = false }: { text: string; wide?: boolean }) {
  const [box, setBox] = useState<{ top: number; left: number; below: boolean } | null>(null);
  /*
   * Open is separate from placement. `box` is where the tooltip sits; closing
   * by clearing it would send the tooltip to the top-left corner for the
   * length of its fade, so the flag closes and the placement stays until the
   * next open recomputes it.
   */
  const [open, setOpen] = useState(false);
  // 100ms is the `depart` duration `.animate-emerge` uses on the way out.
  const { render: shown, state } = useExit(open, 100);
  const btn = useRef<HTMLButtonElement>(null);
  const width = wide ? 320 : 250;

  const place = () => {
    const el = btn.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const margin = 10;
    // Open downwards when there is not enough room above — the case for any
    // marker in the header bar.
    const below = r.top < 220;
    const left = Math.min(
      Math.max(margin, r.left + r.width / 2 - width / 2),
      window.innerWidth - width - margin,
    );
    setBox({ top: below ? r.bottom + 8 : r.top - 8, left, below });
    setOpen(true);
  };

  // Close on outside click or Escape. Scrolling invalidates the position, so
  // close on that too.
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", close);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label="Show explanation"
        aria-expanded={open}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (open) setOpen(false);
          else place();
        }}
        className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border text-[12px] leading-none transition-colors ${
          box
            ? "border-ink-700 bg-ink-900 text-on-solid"
            : "border-ink-300 text-ink-500 hover:border-ink-500 hover:text-ink-700"
        }`}
      >
        ?
      </button>

      {shown &&
        box &&
        typeof document !== "undefined" &&
        createPortal(
          // Two elements, not one: the outer box owns the placement
          // transform and the inner one owns the animation. Putting both on
          // the same element lets the keyframe's `transform` replace the
          // `translateY(-100%)` that flips the tooltip above its trigger, so
          // a tooltip opening upward jumped down over the control it
          // describes on the first frame.
          <div
            role="tooltip"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              top: box.top,
              left: box.left,
              width,
              transform: box.below ? undefined : "translateY(-100%)",
            }}
            className="fixed z-[100]"
          >
            <div
              style={{ transformOrigin: box.below ? "top left" : "bottom left" }}
              data-state={state}
              className="prose-body animate-emerge whitespace-pre-line rounded-xl bg-ink-900 px-3.5 py-3 text-[13px] text-on-solid shadow-[var(--shadow-overlay)]"
            >
              {text}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

/** Chevron, used wherever something sorts or expands. */
export function Chevron({ up = false, className = "" }: { up?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      aria-hidden
      className={className}
      style={up ? { transform: "rotate(180deg)" } : undefined}
    >
      <path
        d="M4.5 6.5 8 10l3.5-3.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
