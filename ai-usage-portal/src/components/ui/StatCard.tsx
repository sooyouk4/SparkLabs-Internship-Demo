import type { ReactNode } from "react";
import Card from "@/components/ui/Card";
import HelpTip from "@/components/help-tip";

export default function StatCard({
  label,
  value,
  sub,
  tip,
  subTone,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tip?: ReactNode;
  subTone?: "success" | "danger";
}) {
  return (
    <Card>
      <div className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-faint)]">
        <span>{label}</span>
        {tip && <HelpTip text={tip} />}
      </div>
      <div className="text-[28px] leading-none font-semibold tracking-[-0.025em] tabular-nums mt-2.5 text-[var(--text-strong)]">
        {value}
      </div>
      {sub && (
        <div
          className={`text-xs mt-2 ${
            subTone === "danger"
              ? "text-[var(--up)] font-medium"
              : subTone === "success"
                ? "text-[var(--down)] font-medium"
                : "text-[var(--text-muted)]"
          }`}
        >
          {sub}
        </div>
      )}
    </Card>
  );
}
