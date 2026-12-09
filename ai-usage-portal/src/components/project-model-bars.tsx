import { chartColorAt } from "@/lib/chart-colors";
import ChartTable from "@/components/ui/ChartTable";

export type ProjectBarRow = {
  projectId: string;
  projectName: string;
  teamName: string;
  isMeasured: boolean;
  models: { model: string; usageUsd: number }[];
};

function formatUsd(n: number) {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function ProjectModelBars({ rows }: { rows: ProjectBarRow[] }) {
  const allModels = [...new Set(rows.flatMap((r) => r.models.map((m) => m.model)))];
  const colorByModel = new Map(allModels.map((m, i) => [m, chartColorAt(i)]));

  return (
    <div className="flex flex-col gap-5">
      {rows.map((r) => {
        const total = r.models.reduce((sum, m) => sum + m.usageUsd, 0) || 1;
        return (
          <div key={r.projectId}>
            <div className="flex items-baseline justify-between gap-3 text-sm mb-1.5">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="font-medium truncate" title={r.projectName}>{r.projectName}</span>
                <span className="min-w-0 truncate text-xs text-[var(--text-faint)]" title={r.teamName}>
                  {r.teamName}
                </span>
                {!r.isMeasured && (
                  <span className="shrink-0 text-[11px] text-[var(--text-faint)]">(estimated)</span>
                )}
              </div>
              <span className="u-meta shrink-0 whitespace-nowrap text-[var(--text-muted)]">
                {formatUsd(total)}
              </span>
            </div>
            <div className="h-3 rounded-full bg-[var(--surface-muted)] overflow-hidden flex gap-[2px]">
              {r.models.map((m) => (
                <div
                  key={m.model}
                  style={{
                    width: `${(m.usageUsd / total) * 100}%`,
                    background: colorByModel.get(m.model),
                  }}
                  title={`${m.model}: ${formatUsd(m.usageUsd)}`}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5">
              {r.models.map((m) => (
                <span key={m.model} className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: colorByModel.get(m.model) }}
                  />
                  {m.model} · {formatUsd(m.usageUsd)}
                </span>
              ))}
            </div>
          </div>
        );
      })}
      {rows.length === 0 && (
        <p className="text-[13px] text-[var(--text-faint)]">No model usage data yet.</p>
      )}

      <ChartTable
        caption="Model spend by project"
        columns={["Project", "Model", "Spend"]}
        rows={rows.flatMap((r) =>
          r.models.map((m) => [r.projectName, m.model, formatUsd(m.usageUsd)])
        )}
      />
    </div>
  );
}
