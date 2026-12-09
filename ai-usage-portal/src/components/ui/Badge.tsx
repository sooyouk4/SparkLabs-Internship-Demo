import { ReactNode } from "react";

/**
 * Three kinds of label, one look each.
 *
 * - **signal** — why a thing is in front of you: over its limit, unreviewed,
 *   awaiting a key. It is the only kind that may carry colour.
 * - **attribute** — what a thing is: a provider, a division, a plan. Always
 *   neutral, because an attribute is never the reason you are looking.
 * - **status** — where something stands. Rendered as a dot and text with no
 *   chip, so it can never be mistaken for a control. Status sits where buttons
 *   sit, and a pill there reads as something still to be clicked.
 *
 * Colour is spent on signals only, and red on exactly three things: an error,
 * a deletion, and spend past its limit.
 */
export type BadgeTone = "neutral" | "accent" | "alarm";
export type BadgeKind = "signal" | "attribute" | "status";

const chipTone: Record<BadgeTone, string> = {
  neutral: "bg-[var(--surface-muted)] text-[var(--text-muted)]",
  accent: "bg-[var(--accent-soft)] text-[var(--accent)]",
  alarm: "bg-[var(--alarm-soft)] text-[var(--alarm)]",
};

const dotTone: Record<BadgeTone, string> = {
  neutral: "bg-[var(--text-dim)]",
  accent: "bg-[var(--accent)]",
  alarm: "bg-[var(--alarm)]",
};

export default function Badge({
  children,
  kind = "attribute",
  tone,
  className = "",
}: {
  children: ReactNode;
  kind?: BadgeKind;
  /** Defaults to neutral for attributes, accent for signals. */
  tone?: BadgeTone;
  className?: string;
}) {
  const resolved: BadgeTone = tone ?? (kind === "signal" ? "accent" : "neutral");

  if (kind === "status") {
    return (
      <span
        className={`inline-flex items-center gap-1.5 w-fit text-[12px] text-[var(--text-muted)] whitespace-nowrap ${className}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotTone[resolved]}`} aria-hidden="true" />
        {children}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 w-fit rounded-md px-2 py-0.5 text-[12px] font-medium whitespace-nowrap ${chipTone[resolved]} ${className}`}
    >
      {children}
    </span>
  );
}
