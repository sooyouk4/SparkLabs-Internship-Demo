import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { fetchAnthropicCostByWorkspaceAndModelMulti, monthRangeRfc3339 } from "@/lib/anthropic";
import { getAllAnthropicAdminCostKeys } from "@/lib/provider-accounts";
import { toPieData, groupIntoLatestMonthUsage, TOKEN_SECTION_TABS, teamScopedLabel, hasNonZeroValue } from "@/lib/usage-view";
import { CLAUDE_UPLOAD_PROVIDER } from "@/lib/claude-usage-constants";
import type { UsageValueFormat } from "@/lib/format-usage-value";
import DonutChart from "@/components/donut-chart";
import UsageSectionTabs from "@/components/usage-section-tabs";
import { UsageSection, SyncBadge, CsvBadge } from "@/components/usage-section";
import ModelUsageAgentFilter from "@/components/model-usage-agent-filter";
import PageHeader from "@/components/ui/PageHeader";
import UsageTotalSummary from "@/components/usage-total-summary";
import Card from "@/components/ui/Card";
import Button from "@/components/ui/Button";

export const dynamic = "force-dynamic";

export default async function AnthropicUsagePage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/guide");
  }

  const supabase = supabaseAdmin();
  const [{ data: anthropicKeys }, { data: claudeUploadRows }] = await Promise.all([
    supabase
      .from("api_keys")
      .select("label, team_id, provider_hash, teams:team_id(name)")
      .eq("service", "Anthropic")
      .neq("status", "revoked")
      .not("provider_hash", "is", null),
    supabase
      .from("usage_logs")
      .select("model, tokens_in, tokens_out, cost_usd, occurred_at, via")
      .eq("provider", CLAUDE_UPLOAD_PROVIDER)
      .order("occurred_at", { ascending: true }),
  ]);

  const workspaceTeamName = new Map((anthropicKeys ?? []).map((k) => [k.provider_hash as string, (k.teams as unknown as { name: string } | null)?.name ?? "-"]));
  const modelTotals = new Map<string, { usage: number; requests: number }>();
  const teamTotals = new Map<string, { usage: number; requests: number }>();
  const workspaceRows = (anthropicKeys ?? []).map((k) => ({
    workspaceId: k.provider_hash as string,
    label: k.label ?? "(unnamed)",
    teamName: (k.teams as unknown as { name: string } | null)?.name ?? "-",
    usage: 0,
  }));

  const uploadMonth = groupIntoLatestMonthUsage(claudeUploadRows ?? []).month;
  const costRange = uploadMonth ? monthRangeRfc3339(uploadMonth) : undefined;

  const anthropicAdminKeys = await getAllAnthropicAdminCostKeys();
  if (anthropicAdminKeys.length > 0) {
    try {
      const costs = await fetchAnthropicCostByWorkspaceAndModelMulti(anthropicAdminKeys, costRange);
      const usageByWorkspaceId = new Map<string, number>();
      for (const r of costs) {
        if (r.costUsd <= 0) continue;

        const m = modelTotals.get(r.model) ?? { usage: 0, requests: 0 };
        modelTotals.set(r.model, { usage: m.usage + r.costUsd, requests: 0 });

        const teamName = workspaceTeamName.get(r.workspaceId);
        if (!teamName) continue;

        const t = teamTotals.get(teamName) ?? { usage: 0, requests: 0 };
        teamTotals.set(teamName, { usage: t.usage + r.costUsd, requests: 0 });

        usageByWorkspaceId.set(r.workspaceId, (usageByWorkspaceId.get(r.workspaceId) ?? 0) + r.costUsd);
      }
      for (const row of workspaceRows) {
        row.usage = usageByWorkspaceId.get(row.workspaceId) ?? 0;
      }
    } catch {
    }
  }

  const modelPie = toPieData([...modelTotals.entries()].map(([label, v]) => ({ label, usage: v.usage, requests: v.requests })).sort((a, b) => b.usage - a.usage));
  const teamPie = toPieData([...teamTotals.entries()].map(([label, v]) => ({ label, usage: v.usage, requests: v.requests })).sort((a, b) => b.usage - a.usage));
  const claudeUpload = groupIntoLatestMonthUsage(claudeUploadRows ?? []);

  const uploadModelTokens = new Map<string, number>();
  for (const row of claudeUploadRows ?? []) {
    if (claudeUpload.month && row.occurred_at.slice(0, 7) !== claudeUpload.month) continue;
    const tokens = Number(row.tokens_in ?? 0) + Number(row.tokens_out ?? 0);
    uploadModelTokens.set(row.model, (uploadModelTokens.get(row.model) ?? 0) + tokens);
  }
  const uploadModelData = [...uploadModelTokens.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);

  const modelTokensLabel: Record<string, ReactNode> = {};
  for (const [model, tokens] of uploadModelTokens) {
    modelTokensLabel[model] = <>{tokens.toLocaleString("en-US")} tokens</>;
  }

  const hasCostBreakdown = hasNonZeroValue(modelPie.data);
  const modelBreakdown: { data: { label: string; value: number }[]; format: UsageValueFormat; byUpload: boolean } =
    hasCostBreakdown
      ? { data: modelPie.data, format: modelPie.byRequests ? "requests" : "usd", byUpload: false }
      : { data: uploadModelData, format: "tokens", byUpload: true };
  const workspacePieData = [...workspaceRows]
    .sort((a, b) => b.usage - a.usage)
    .map((r) => ({ label: teamScopedLabel(r.teamName, r.label), value: r.usage }));

  return (
    <div className="flex flex-col gap-7">
      <PageHeader
        title="Anthropic API"
        subtitle="This month's cost per model for calls made directly through the division-issued Anthropic workspaces, alongside the token usage CSV uploaded from the Anthropic console."
        action={
          <Link href="/subscription-usage/upload">
            <Button type="button" variant="secondary" size="sm">
              Upload token usage CSV
            </Button>
          </Link>
        }
      />
      <UsageSectionTabs items={TOKEN_SECTION_TABS} />

      <UsageTotalSummary
        items={[
          {
            label: <>{uploadMonth ?? "This month"} spend</>,
            rows: modelPie.data,
            format: modelPie.byRequests ? "requests" : "usd",
            note: "From the Anthropic cost report",
          },
          {
            label: claudeUpload.month ? <>{claudeUpload.month} tokens</> : "Tokens",
            rows: uploadModelData,
            format: "tokens",
            note: "From the uploaded CSV",
          },
        ]}
      />

      <UsageSection
        title={modelBreakdown.byUpload ? "Token share by model" : "Spend share by model"}
        hint="Which model the money is going to"
        tip={
          modelBreakdown.byUpload
            ? "No workspace cost has come through the cost report yet, so this shows token usage per model from the uploaded CSV instead — tokens, not money."
            : <>Cost per model for {uploadMonth ?? "this month"}, from the Anthropic cost report. It covers the same period as the token chart below.</>
        }
        source={
          modelBreakdown.byUpload ? (
            claudeUpload.month ? <CsvBadge month={claudeUpload.month} /> : null
          ) : (
            <SyncBadge label={uploadMonth ?? "This month"} />
          )
        }
      >
        <Card>
          <DonutChart
            data={modelBreakdown.data}
            format={modelBreakdown.format}
            size="lg"
            shape="bars"
            secondaryByLabel={modelBreakdown.byUpload ? undefined : modelTokensLabel}
          />
          {modelPie.data.length === 0 && <p className="text-sm text-[var(--text-faint)]">No Anthropic API usage data yet.</p>}
        </Card>
      </UsageSection>

      {teamPie.data.length > 0 && (
        <UsageSection
          title="Usage share by division"
          hint="Which divisions are spending, and how much"
          source={<SyncBadge label={uploadMonth ?? "This month"} />}
        >
          <Card>
            <DonutChart data={teamPie.data} format={teamPie.byRequests ? "requests" : "usd"} size="lg" shape="bars" />
          </Card>
        </UsageSection>
      )}

      {workspacePieData.length > 0 && (
        <UsageSection
          title="Usage share by workspace"
          hint="Which workspace within each division is spending"
          tip="Spend share labelled by division and workspace. A division's total combines every workspace it has, so this breaks the same figure down per workspace."
          source={<SyncBadge label={uploadMonth ?? "This month"} />}
        >
          <Card>
            {hasNonZeroValue(workspacePieData) ? (
              <DonutChart data={workspacePieData} format="usd" size="lg" shape="bars" />
            ) : (
              <p className="text-sm text-[var(--text-faint)]">
                All {workspacePieData.length} registered workspaces are still at $0 this month.
              </p>
            )}
          </Card>
        </UsageSection>
      )}

      {claudeUpload.month && (
        <UsageSection
          title="Token usage"
          hint="Tokens by model, by day"
          tip="Taken from the CSV exported from the Anthropic console's Usage tab — a manual upload rather than a live sync. Only the most recently uploaded month is shown."
          source={<CsvBadge month={claudeUpload.month} />}
        >
          <Card>
            <ModelUsageAgentFilter agents={claudeUpload.agents} allData={claudeUpload.allData} dataByAgent={claudeUpload.byAgent} metric="tokens" />
          </Card>
        </UsageSection>
      )}
    </div>
  );
}
