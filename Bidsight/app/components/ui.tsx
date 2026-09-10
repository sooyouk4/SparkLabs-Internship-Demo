"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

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

export function ScoreRing({
  total,
  max,
  size = 54,
}: {
  total: number | null;
  max: number | null;
  size?: number;
}) {
  const grade = gradeOf(total, max);
  const pct = total !== null && max ? total / max : 0;
  const stroke = 4.5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90 overflow-visible">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-ink-200)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={grade.tone.solid}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          style={{ transition: "stroke-dashoffset .5s cubic-bezier(.16,1,.3,1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        {total === null ? (
          <span className="text-[12px] text-ink-400">–</span>
        ) : (
          <>
            <span className="tnum tight text-[17px] font-bold text-ink-900">{total}</span>
            <span className="tnum text-[9px] font-medium text-ink-400">/{max}</span>
          </>
        )}
      </div>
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
        const tone = scoreTone(v);
        return (
          <div
            key={a.key}
            className="flex w-[44px] flex-col items-center gap-1"
            title={`${a.label}: ${v === null ? "not scored" : `${v} of 5`}`}
          >
            <span
              className="text-[10.5px] font-semibold leading-none"
              style={{ color: v === null ? "var(--color-ink-300)" : "var(--color-ink-400)" }}
            >
              {a.short}
            </span>
            <span
              className="tnum grid h-[24px] w-full place-items-center rounded-[6px] text-[12px] font-bold leading-none"
              style={{ background: tone.tint, color: tone.text }}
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
  const tone = scoreTone(value);
  return (
    <span
      className="tnum inline-flex h-[22px] w-[22px] items-center justify-center rounded-[6px] text-[12px] font-bold"
      style={{ background: tone.tint, color: tone.text }}
    >
      {value === null ? "–" : value}
    </span>
  );
}

/* ── Small parts ──────────────────────────────────────────── */

export function Badge({
  children,
  variant = "quiet",
}: {
  children: ReactNode;
  variant?: "quiet" | "outline" | "solid" | "warn";
}) {
  const cls = {
    quiet: "bg-ink-100 text-ink-600",
    outline: "border border-ink-200 bg-white text-ink-600",
    solid: "bg-ink-900 text-white",
    warn: "border border-[var(--color-s3)] bg-[var(--color-s3-tint)] text-[var(--color-s3-text)]",
  }[variant];
  return (
    // Badges are short labels and must never wrap — "Public body" was
    // splitting across two lines in narrow table columns.
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md px-1.5 py-[3px] text-[12px] font-semibold leading-none ${cls}`}
    >
      {children}
    </span>
  );
}

/** Days until the tender closes. */
export function DdayChip({ iso }: { iso: string | null }) {
  const d = dday(iso);
  if (d === null) return <span className="text-[12px] text-ink-400">No closing date</span>;
  if (d < 0)
    return (
      <span className="rounded-md bg-ink-100 px-1.5 py-[3px] text-[12px] font-semibold leading-none text-ink-400">
        Closed
      </span>
    );

  const urgent = d <= 3;
  const soon = d <= 7;
  const tone = urgencyTone(d);
  return (
    <span
      className="tnum rounded-md px-1.5 py-[3px] text-[12px] font-bold leading-none"
      style={
        urgent
          ? { background: tone.solid, color: "#fff" }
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
        className={`h-8 w-full cursor-pointer appearance-none rounded-lg border pl-2.5 pr-7 text-[12px] font-medium transition
          ${
            accent
              ? "border-brand-200 bg-brand-50 text-brand-700 hover:border-brand-500"
              : "border-ink-200 bg-white text-ink-700 hover:border-ink-300"
          }`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <svg
        className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-ink-400"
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
      <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-ink-400">{label}</div>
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
  };

  // Close on outside click or Escape. Scrolling invalidates the position, so
  // close on that too.
  useEffect(() => {
    if (!box) return;
    const close = () => setBox(null);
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
  }, [box]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label="Show explanation"
        aria-expanded={Boolean(box)}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (box) setBox(null);
          else place();
        }}
        className={`grid h-[17px] w-[17px] shrink-0 place-items-center rounded-full border text-[11px] font-bold leading-none transition ${
          box
            ? "border-ink-700 bg-ink-900 text-white"
            : "border-ink-300 text-ink-400 hover:border-ink-500 hover:text-ink-700"
        }`}
      >
        ?
      </button>

      {box &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="tooltip"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              top: box.top,
              left: box.left,
              width,
              transform: box.below ? undefined : "translateY(-100%)",
            }}
            className="prose-body animate-reveal fixed z-[100] whitespace-pre-line rounded-xl bg-ink-900 px-3.5 py-3 text-[12.5px] font-medium text-white shadow-[0_8px_30px_rgba(18,22,29,.28)]"
          >
            {text}
          </div>,
          document.body,
        )}
    </>
  );
}
