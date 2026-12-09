import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { fetchOpenAICostByProjectAndModel, fetchOpenAIModelTokenUsage, modelFromLineItem } from "@/lib/openai";
import { TOKEN_SECTION_TABS, teamScopedLabel, hasNonZeroValue } from "@/lib/usage-view";
import DonutChart from "@/components/donut-chart";
import UsageSectionTabs from "@/components/usage-section-tabs";
import { UsageSection, SyncBadge } from "@/components/usage-section";
import PageHeader from "@/components/ui/PageHeader";
import UsageTotalSummary from "@/components/usage-total-summary";
import Card from "@/components/ui/Card";
import { getAdminCostKey } from "@/lib/provider-accounts";

export const dynamic = "force-dynamic";

export default async function OpenAiUsagePage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/guide");
  }

  const supabase = supabaseAdmin();
  const { data: openaiKeys } = await supabase
    .from("api_keys")
    .select("label, team_id, provider_hash, teams:team_id(name)")
    .eq("service", "OpenAI")
    .neq("status", "revoked")
    .not("provider_hash", "is", null);

  const projectTeamName = new Map((openaiKeys ?? []).map((k) => [k.provider_hash as string, (k.teams as unknown as { name: string } | null)?.name ?? "-"]));
  const projectRows = (openaiKeys ?? []).map((k) => ({
    projectId: k.provider_hash as string,
    label: k.label ?? "(unnamed)",
    teamName: (k.teams as unknown as { name: string } | null)?.name ?? "-",
    usage: 0,
  }));
  const modelCostTotals = new Map<string, number>();
  const tokensByModel = new Map<string, number>();

  const openaiKey = await getAdminCostKey("openai");
  if (openaiKey) {
    try {
      const costs = await fetchOpenAICostByProjectAndModel(openaiKey);
      const usageByProjectId = new Map<string, number>();
      for (const r of costs) {
        if (r.costUsd > 0) {
          const model = modelFromLineItem(r.model) ?? r.model;
          modelCostTotals.set(model, (modelCostTotals.get(model) ?? 0) + r.costUsd);
        }

        if (!projectTeamName.has(r.projectId)) continue;
        usageByProjectId.set(r.projectId, (usageByProjectId.get(r.projectId) ?? 0) + r.costUsd);
      }
      for (const row of projectRows) {
        row.usage = usageByProjectId.get(row.projectId) ?? 0;
      }
    } catch {
    }
  }

  let modelTokenPie: { data: { label: string; value: number }[] } = { data: [] };
  if (openaiKey) {
    try {
      const modelUsage = await fetchOpenAIModelTokenUsage(openaiKey);
      for (const m of modelUsage) {
        const tokens = m.inputTokens + m.outputTokens;
        tokensByModel.set(m.model, (tokensByModel.get(m.model) ?? 0) + tokens);
      }
      modelTokenPie = {
        data: [...tokensByModel.entries()]
          .map(([label, value]) => ({ label, value }))
          .filter((d) => d.value > 0)
          .sort((a, b) => b.value - a.value),
      };
    } catch {
    }
  }

  const modelCostData = [...modelCostTotals.entries()]
    .map(([label, value]) => ({ label, value }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);
  const hasModelCost = modelCostData.length > 0;

  const modelSecondary: Record<string, ReactNode> = {};
  for (const [model, tokens] of tokensByModel) {
    if (tokens > 0) modelSecondary[model] = <>{tokens.toLocaleString("en-US")} tokens</>;
  }

  const projectPieData = [...projectRows]
    .sort((a, b) => b.usage - a.usage)
    .map((r) => ({ label: teamScopedLabel(r.teamName, r.label), value: r.usage }));

  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="OpenAI API" subtitle="This month's cost per model for calls made directly through the division-issued OpenAI projects." />
      <UsageSectionTabs items={TOKEN_SECTION_TABS} />

      <UsageTotalSummary
        items={[
          {
            label: "Spend this month",
            rows: modelCostData,
            format: "usd",
            note: "From the costs report",
          },
          {
            label: "Tokens this month",
            rows: modelTokenPie.data,
            format: "tokens",
            note: "From the usage report",
          },
        ]}
      />

      <UsageSection
        title={hasModelCost ? "Spend share by model" : "Token usage share by model"}
        hint="Which model the money is going to"
        tip={
          hasModelCost
            ? "This month's cost per model. Input, output and cached charges for the same model are combined into one segment, so the whole chart equals this month's bill. Non-model line items, such as tool calls, appear as their own segment. Select an item to see its token count as well."
            : "This month's token usage (input plus output) per model, from the usage report. The billing line items do not carry model names, so cost cannot be split by model — tokens are shown instead."
        }
        source={<SyncBadge label="This month" />}
      >
        <Card>
          <DonutChart
            data={hasModelCost ? modelCostData : modelTokenPie.data}
            format={hasModelCost ? "usd" : "tokens"}
            size="lg"
            shape="bars"
            secondaryByLabel={hasModelCost ? modelSecondary : undefined}
          />
          {modelTokenPie.data.length === 0 && !hasModelCost && (
            <p className="text-sm text-[var(--text-faint)]">No OpenAI API usage data yet.</p>
          )}
        </Card>
      </UsageSection>

      {projectPieData.length > 0 && (
        <UsageSection
          title="Usage share by project"
          hint="Which project within each division is spending"
          tip="This month's spend share labelled by division and project. Projects that are registered but have no spend this month show as $0."
          source={<SyncBadge label="This month" />}
        >
          <Card>
            {hasNonZeroValue(projectPieData) ? (
              <DonutChart data={projectPieData} format="usd" size="lg" shape="bars" />
            ) : (
              <p className="text-sm text-[var(--text-faint)]">
                All {projectPieData.length} registered projects are still at $0 this month.
              </p>
            )}
          </Card>
        </UsageSection>
      )}
    </div>
  );
}
