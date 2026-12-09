import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { fetchKeyActivity } from "@/lib/openrouter";
import { toPieData, TOKEN_SECTION_TABS, teamScopedLabel, hasNonZeroValue } from "@/lib/usage-view";
import DonutChart from "@/components/donut-chart";
import UsageSectionTabs from "@/components/usage-section-tabs";
import { UsageSection, SyncBadge } from "@/components/usage-section";
import PageHeader from "@/components/ui/PageHeader";
import UsageTotalSummary from "@/components/usage-total-summary";
import Card from "@/components/ui/Card";

export const dynamic = "force-dynamic";

export default async function OpenRouterUsagePage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/guide");
  }

  const supabase = supabaseAdmin();
  const { data: proxyKeys } = await supabase
    .from("api_keys")
    .select("label, team_id, provider_hash, teams:team_id(name)")
    .eq("service", "OpenRouter")
    .eq("status", "active");

  const modelTotals = new Map<string, { usage: number; requests: number; tokens: number }>();
  const teamTotals = new Map<string, { usage: number; requests: number }>();
  const projectTotals = new Map<string, { teamName: string; usage: number }>();

  await Promise.all(
    (proxyKeys ?? []).map(async (key) => {
      if (!key.provider_hash) return;
      try {
        const activity = await fetchKeyActivity(key.provider_hash);
        const teamName = (key.teams as unknown as { name: string } | null)?.name ?? "-";
        const projectLabel = key.label ?? "(unnamed)";
        for (const a of activity) {
          const m = modelTotals.get(a.model) ?? { usage: 0, requests: 0, tokens: 0 };
          modelTotals.set(a.model, {
            usage: m.usage + a.usage,
            requests: m.requests + a.requests,
            tokens: m.tokens + a.tokens,
          });

          const t = teamTotals.get(teamName) ?? { usage: 0, requests: 0 };
          teamTotals.set(teamName, { usage: t.usage + a.usage, requests: t.requests + a.requests });

          const p = projectTotals.get(projectLabel) ?? { teamName, usage: 0 };
          projectTotals.set(projectLabel, { teamName, usage: p.usage + a.usage });
        }
      } catch {
      }
    })
  );

  const modelPie = toPieData(
    [...modelTotals.entries()].map(([label, v]) => ({ label, usage: v.usage, requests: v.requests })).sort((a, b) => b.usage - a.usage)
  );
  const teamPie = toPieData(
    [...teamTotals.entries()].map(([label, v]) => ({ label, usage: v.usage, requests: v.requests })).sort((a, b) => b.usage - a.usage)
  );
  const modelTokensLabel: Record<string, ReactNode> = {};
  const tokenRows = [...modelTotals.entries()]
    .map(([label, v]) => ({ label, value: v.tokens }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value);
  for (const [model, v] of modelTotals) {
    if (v.tokens > 0) modelTokensLabel[model] = <>{v.tokens.toLocaleString("en-US")} tokens</>;
  }

  const projectPieData = [...projectTotals.entries()]
    .sort((a, b) => b[1].usage - a[1].usage)
    .map(([label, v]) => ({ label: teamScopedLabel(v.teamName, label), value: v.usage }));

  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="OpenRouter API" subtitle="Usage over the last 30 days for the models actually called through the OpenRouter proxy keys." />
      <UsageSectionTabs items={TOKEN_SECTION_TABS} />

      <UsageTotalSummary
        items={[
          {
            label: "Spend, last 30 days",
            rows: modelPie.data,
            format: modelPie.byRequests ? "requests" : "usd",
            note: "Amount actually called through OpenRouter proxy keys",
          },
          {
            label: "Tokens, last 30 days",
            rows: tokenRows,
            format: "tokens",
            note: "Input plus output tokens",
          },
        ]}
      />

      <UsageSection
        title="Share by model"
        hint="Which model the money is going to"
        tip="If every cost is $0 — free models, for instance — request counts are shown instead. Select an item to see that model's token count as well."
        source={<SyncBadge label="Last 30 days" />}
      >
        <Card>
          <DonutChart
            data={modelPie.data}
            format={modelPie.byRequests ? "requests" : "usd"}
            size="lg"
            shape="bars"
            secondaryByLabel={modelTokensLabel}
          />
          {modelPie.data.length === 0 && <p className="text-sm text-[var(--text-faint)]">No OpenRouter usage data yet.</p>}
        </Card>
      </UsageSection>

      {teamPie.data.length > 0 && (
        <UsageSection title="Usage share by division" hint="Which divisions are spending, and how much" source={<SyncBadge label="Last 30 days" />}>
          <Card>
            <DonutChart data={teamPie.data} format={teamPie.byRequests ? "requests" : "usd"} size="lg" shape="bars" />
          </Card>
        </UsageSection>
      )}

      {projectPieData.length > 0 && (
        <UsageSection
          title="Usage share by project"
          hint="Which project within each division is spending"
          tip="Spend share over the last 30 days, labelled by division and proxy key. Where a division holds several proxy keys, this separates out how much each project is using."
          source={<SyncBadge label="Last 30 days" />}
        >
          <Card>
            {hasNonZeroValue(projectPieData) ? (
              <DonutChart data={projectPieData} format="usd" size="lg" shape="bars" />
            ) : (
              <p className="text-sm text-[var(--text-faint)]">
                All {projectPieData.length} registered projects are still at $0 over the last 30 days.
              </p>
            )}
          </Card>
        </UsageSection>
      )}
    </div>
  );
}
