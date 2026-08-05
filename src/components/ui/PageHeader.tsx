import { ReactNode } from "react";

export default function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row items-start sm:justify-between gap-3 sm:gap-6 pb-1">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--text-strong)]">{title}</h1>
        {subtitle && (
          <p className="text-[13px] leading-relaxed text-[var(--text-muted)] mt-1.5 max-w-3xl">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
