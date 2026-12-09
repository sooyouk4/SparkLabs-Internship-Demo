import { ReactNode } from "react";

export type CardTone = "default" | "accent" | "warning" | "danger" | "success";

const toneStyles: Record<CardTone, string> = {
  default: "bg-[var(--surface)] border-[var(--border)]",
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
      className={`rounded-xl border shadow-[var(--shadow-sm)] ${toneStyles[tone]} ${
 padded ? "p-5" : "overflow-hidden"
      } ${
        interactive
          ? "transition-[box-shadow,border-color,transform] duration-150 hover:shadow-[var(--shadow-md)] hover:border-[var(--border-strong)] hover:-translate-y-px"
          : ""
      } ${className}`}
    >
      {children}
    </div>
  );
}
