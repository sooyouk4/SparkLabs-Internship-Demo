import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { fetchGcpCostByProjectAndSkuThisMonth, fetchGcpBillingDiagnostics } from "@/lib/gcp-billing";
import { toPieData, TOKEN_SECTION_TABS, hasNonZeroValue } from "@/lib/usage-view";
import DonutChart from "@/components/donut-chart";
import UsageSectionTabs from "@/components/usage-section-tabs";
import { UsageSection, SyncBadge } from "@/components/usage-section";
import PageHeader from "@/components/ui/PageHeader";
import UsageTotalSummary from "@/components/usage-total-summary";
import Card from "@/components/ui/Card";
import { formatDateTime } from "@/lib/format-datetime";

export const dynamic = "force-dynamic";

export default async function GeminiUsagePage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/guide");
  }

  const supabase = supabaseAdmin();
  const { data: geminiKeys } = await supabase
    .from("api_keys")
    .select("team_id, provider_hash, teams:team_id(name)")
    .eq("service", "Gemini")
    .neq("status", "revoked")
    .not("provider_hash", "is", null);

  const projectTeamName = new Map(
    (geminiKeys ?? []).map((k) => [k.provider_hash as string, (k.teams as unknown as { name: string } | null)?.name ?? "-"])
  );
  const skuTotals = new Map<string, number>();
  const teamTotals = new Map<string, number>([...new Set(projectTeamName.values())].map((name) => [name, 0]));

  let diag: Awaited<ReturnType<typeof fetchGcpBillingDiagnostics>> | null = null;
  let diagError: string | null = null;
  try {
    diag = await fetchGcpBillingDiagnostics();
  } catch (err) {
    diagError = String(err instanceof Error ? err.message : err);
  }

  let fetchError: string | null = null;
  try {
    const costs = await fetchGcpCostByProjectAndSkuThisMonth();
    for (const r of costs) {
      if (r.costUsd > 0) {
        skuTotals.set(r.sku, (skuTotals.get(r.sku) ?? 0) + r.costUsd);
      }

      const teamName = projectTeamName.get(r.projectId);
      if (!teamName) continue;
      teamTotals.set(teamName, (teamTotals.get(teamName) ?? 0) + r.costUsd);
    }
  } catch (err) {
    fetchError = String(err instanceof Error ? err.message : err);
  }

  const skuPie = toPieData([...skuTotals.entries()].map(([label, usage]) => ({ label, usage, requests: 0 })).sort((a, b) => b.usage - a.usage));
  const teamPieData = [...teamTotals.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));

  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="Gemini API" subtitle="This month's cost by product for calls made directly through the GCP projects issued to each division, taken from the billing export." />
      <UsageSectionTabs items={TOKEN_SECTION_TABS} />

      <UsageTotalSummary
        items={[
          { label: "Spend this month", rows: skuPie.data, format: "usd", note: "From the billing export" },
        ]}
      />

      {fetchError && (
        <Card>
          <p className="text-sm text-[var(--alarm)]">Cost lookup failed: {fetchError}</p>
        </Card>
      )}

      <UsageSection
        title="Share by product"
        hint="Which product the money is going to"
        tip="This month's cost per product (SKU) for calls made through the GCP projects issued to each division. The billing export refreshes once a day, so figures can lag by up to 24 hours."
        source={<SyncBadge label="This month" />}
      >
        <Card>
          <DonutChart data={skuPie.data} format="usd" size="lg" shape="bars" />
          {skuPie.data.length === 0 && <p className="text-sm text-[var(--text-faint)]">No Gemini API usage data yet.</p>}
        </Card>
      </UsageSection>

      {teamPieData.length > 0 && (
        <UsageSection
          title="Usage share by division"
          hint="Which divisions are spending, and how much"
          tip="Divisions with a registered GCP project ID appear even when their spend this month is $0 — that means registered but not yet used."
          source={<SyncBadge label="This month" />}
        >
          <Card>
            {hasNonZeroValue(teamPieData) ? (
              <DonutChart data={teamPieData} format="usd" size="lg" shape="bars" />
            ) : (
              <p className="text-sm text-[var(--text-faint)]">
                All {teamPieData.length} registered divisions are still at $0 this month.
              </p>
            )}
          </Card>
        </UsageSection>
      )}
      <UsageSection title="Billing data check" hint="For working out why everything reads $0">
      <Card>
        {diagError ? (
          <p className="text-sm text-[var(--alarm)] mt-2">Billing export lookup failed: {diagError}</p>
        ) : diag ? (
          <div className="mt-3 flex flex-col gap-3 text-sm">
            <p className="text-[var(--text-muted)]">
              <span className="font-mono text-xs">{diag.bqProject}.{diag.bqDataset}.{diag.tableId}</span>
            </p>
            {diag.billingAccountId && (
              <p className="text-[var(--text-muted)]">
                Billing account this export is attached to{" "}
                <strong className="font-mono text-[var(--text-strong)]">{diag.billingAccountId}</strong>
                <span className="text-[var(--text-faint)]">
                  {" "}— if Gemini is billed to a different account, this table stays empty.
                </span>
              </p>
            )}
            <p className="text-[var(--text-muted)]">
              Billing data last populated at{" "}
              <strong className="text-[var(--text-strong)]">
                {diag.latestUsageTime
                  ? formatDateTime(diag.latestUsageTime)
                  : "None"}
              </strong>
              <span className="text-[var(--text-faint)]"> — anything used after this is not yet reflected.</span>
            </p>
            {diag.currency && (
              <p className="text-[var(--text-muted)]">
                Billed in <strong className="text-[var(--text-strong)]">{diag.currency}</strong>
                <span className="text-[var(--text-faint)]">
                  {" "}— amounts shown are converted to USD at the export&apos;s own rate.
                </span>
                {diag.unconvertibleRows > 0 && (
                  <span className="text-[var(--text-muted)]">
                    {" "}{diag.unconvertibleRows.toLocaleString("en-US")} rows were excluded because no rate was available.
                  </span>
                )}
              </p>
            )}
            {[
              { title: "This month", rows: diag.thisMonth },
              { title: "Last month", rows: diag.lastMonth },
            ].map(({ title, rows }) => (
              <div key={title}>
                <div className="text-xs font-medium text-[var(--text-faint)] mb-1">{title} — raw billing rows</div>
                {rows.length === 0 ? (
                  <p className="text-[var(--text-faint)] text-xs">No rows — the export has no data yet.</p>
                ) : (
                  <ul className="flex flex-col gap-0.5">
                    {rows.map((r) => {
                      const matched = projectTeamName.has(r.projectId);
                      return (
                        <li key={r.projectId} className="flex items-center justify-between gap-3 text-xs">
                          <span className="font-mono">{r.projectId}</span>
                          <span className="flex items-center gap-2 whitespace-nowrap">
                            <span className="tabular-nums text-[var(--text-muted)]">${r.costUsd.toFixed(4)}</span>
                            <span className={matched ? "text-[var(--text-faint)]" : "text-[var(--text-muted)]"}>
                              {matched ? projectTeamName.get(r.projectId) : "Not registered in the portal — excluded"}
                            </span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ))}
            <div>
              <div className="text-xs font-medium text-[var(--text-faint)] mb-1">GCP projects registered in the portal</div>
              <p className="text-xs font-mono text-[var(--text-muted)]">
                {[...projectTeamName.keys()].join(", ") || "None"}
              </p>
            </div>
          </div>
        ) : null}
      </Card>
      </UsageSection>
    </div>
  );
}
