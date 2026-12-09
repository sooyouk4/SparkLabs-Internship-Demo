import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { canViewInsights } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import HelpTip from "@/components/help-tip";
import ReportGenerateButton from "@/components/report-generate-button";
import ReconciliationForm, { type ReconciliationRow } from "@/components/reconciliation-form";
import ReportContentView from "@/components/report-content-view";
import PageHeader from "@/components/ui/PageHeader";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { formatDateTime } from "@/lib/format-datetime";

export const dynamic = "force-dynamic";

function formatKst(iso: string) {
  return formatDateTime(iso);
}

export default async function ReportsPage() {
  const session = await auth();
  if (!canViewInsights(session?.user?.email)) {
    redirect("/");
  }

  const supabase = supabaseAdmin();
  const [{ data: reports }, { data: subs }, { data: usageLogs }, { data: reconciliations }] = await Promise.all([
    supabase
      .from("reports")
      .select("id, period_label, content, anomalies, generated_by, created_at")
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.from("subscriptions").select("monthly_cost_krw"),
    supabase.from("usage_logs").select("provider, cost_usd, occurred_at"),
    supabase
      .from("reconciliations")
      .select("id, period_label, tracked_total_krw, actual_total_krw, diff_krw, note, confirmed_by, created_at")
      .order("created_at", { ascending: false })
      .limit(12),
  ]);

  const [latest, ...history] = reports ?? [];
  const anomalies: {
    label: string;
    teamName: string;
    projectName: string | null;
    reason: string;
  }[] = latest?.anomalies ?? [];

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const nextMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const periodLabel = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;

  const latestByProvider = new Map<string, number>();
  for (const row of usageLogs ?? []) {
    if (row.occurred_at < monthStart.toISOString() || row.occurred_at >= nextMonthStart.toISOString()) continue;
    const existing = latestByProvider.get(row.provider);
    if (existing === undefined) latestByProvider.set(row.provider, Number(row.cost_usd ?? 0));
  }
  const usageTotalUsd = [...latestByProvider.values()].reduce((sum, v) => sum + v, 0);
  const subTotal = (subs ?? []).reduce((sum, s) => sum + Number(s.monthly_cost_krw ?? 0), 0);
  const trackedTotalKrw = subTotal;

  const reconciliationRows: ReconciliationRow[] = (reconciliations ?? []).map((r) => ({
    id: r.id,
    periodLabel: r.period_label,
    trackedTotalKrw: Number(r.tracked_total_krw),
    actualTotalKrw: Number(r.actual_total_krw),
    diffKrw: Number(r.diff_krw),
    note: r.note,
    confirmedBy: r.confirmed_by,
    createdAt: r.created_at,
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={
          <>
            Reports
            <HelpTip text="A summary and set of suggestions written from the spend, usage and project data currently held. Generated automatically on the first of each month, and on demand whenever you need it." />
          </>
        }
        subtitle="A regular review report for sharing with leadership and Business Support."
        action={
          <div className="flex items-center gap-2">
            <a href="/reports/preview" target="_blank" rel="noreferrer">
              <Button type="button" variant="secondary" size="sm">
                View as email
              </Button>
            </a>
            <ReportGenerateButton />
          </div>
        }
      />

      {anomalies.length > 0 && (
        <div className="rounded-2xl border border-[var(--alarm)]/35 bg-[var(--alarm-soft)] p-5">
          <h2 className="text-sm font-medium text-[var(--alarm)] mb-2">
            Usage anomaly detected — possible key exposure
          </h2>
          <div className="flex flex-col gap-2">
            {anomalies.map((a, i) => (
              <div key={i} className="text-sm">
                <span className="font-medium">{a.label}</span>
                <span className="text-[var(--text-muted)]">
                  {" "}
                  ({a.teamName}
                  {a.projectName && ` · ${a.projectName}`})
                </span>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">{a.reason}</p>
                <p className="text-xs text-[var(--alarm)] mt-0.5">
                  → We recommend revoking and reissuing this key on the API Keys screen.
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {latest ? (
        <Card>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-medium">Latest report</h2>
            <span className="text-xs text-[var(--text-faint)]">
              {formatKst(latest.created_at)} · {latest.generated_by}
            </span>
          </div>
          <ReportContentView content={latest.content} />
        </Card>
      ) : (
        <p className="text-sm text-[var(--text-faint)]">
          No reports generated yet. Use the button above to create one now.
        </p>
      )}

      <ReconciliationForm
        periodLabel={periodLabel}
        trackedTotalKrw={trackedTotalKrw}
        usageUsdNote={<>API spend over the same period: ${usageTotalUsd.toFixed(2)} — billed in dollars, and excluded from the comparison above</>}
        history={reconciliationRows}
      />

      {history.length > 0 && (
        <Card>
          <h2 className="text-sm font-medium mb-3">Previous reports</h2>
          <div className="flex flex-col gap-3">
            {history.map((r) => (
              <details key={r.id} className="text-sm">
                <summary className="cursor-pointer text-[var(--text-muted)]">
                  {formatKst(r.created_at)} · {r.generated_by}
                </summary>
                <div className="mt-2">
                  <ReportContentView content={r.content} compact />
                </div>
              </details>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
