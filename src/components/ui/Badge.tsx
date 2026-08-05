import { ReactNode } from "react";

export type BadgeTone = "success" | "warning" | "danger" | "neutral" | "accent";

const toneStyles: Record<BadgeTone, { chip: string; dot: string }> = {
  success: { chip: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", dot: "bg-emerald-500" },
  warning: { chip: "bg-amber-500/12 text-amber-700 dark:text-amber-400", dot: "bg-amber-500" },
  danger: { chip: "bg-red-500/10 text-red-700 dark:text-red-400", dot: "bg-red-500" },
  neutral: { chip: "bg-[var(--surface-muted)] text-[var(--text-muted)]", dot: "bg-[var(--text-faint)]" },
  accent: { chip: "bg-[var(--accent-soft)] text-[var(--accent)]", dot: "bg-[var(--accent)]" },
};

export default function Badge({
  children,
  tone = "neutral",
  dot = false,
  className = "",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
}) {
  const style = toneStyles[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 w-fit rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${style.chip} ${className}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`} />}
      {children}
    </span>
  );
}
