import { ReactNode } from "react";

export type CardTone = "default" | "accent" | "warning" | "danger" | "success";

const toneStyles: Record<CardTone, string> = {
  default: "bg-[var(--surface)] border-[var(--panel-edge)]",
  accent: "bg-[var(--surface)] border-[var(--accent)]/35",
  warning: "bg-[var(--surface-muted)] border-[var(--border-strong)]",
  danger: "bg-[var(--alarm-soft)] border-[var(--alarm)]/35",
  success: "bg-[var(--accent-soft)] border-[var(--accent)]/30",
};

export default function Card({
  children,
  className = "",
  padded = true,
  tone = "default",
  interactive = false,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
  tone?: CardTone;
  interactive?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border shadow-[var(--shadow-panel)] ${toneStyles[tone]} ${
 padded ? "p-6" : "overflow-hidden"
      } ${
        interactive
          ? "transition-[box-shadow,border-color] duration-200 hover:shadow-[var(--shadow-panel-hover)] hover:border-[var(--border-strong)]"
          : ""
      } ${className}`}
    >
      {children}
    </div>
  );
}
