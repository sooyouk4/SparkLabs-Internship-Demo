import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { isTeamLeadOfTeam } from "@/lib/team-leads";
import { supabaseAdmin } from "@/lib/supabase";
import { formatUsd } from "@/lib/sample-data";
import { fetchKeyActivity } from "@/lib/openrouter";
import { fetchAnthropicCostByWorkspaceAndModelMulti } from "@/lib/anthropic";
import { getAllAnthropicAdminCostKeys } from "@/lib/provider-accounts";
import { fetchOpenAICostByProjectAndModel } from "@/lib/openai";
import { formatRequests, toPieData } from "@/lib/usage-view";
import HelpTip from "@/components/help-tip";
import DonutChart from "@/components/donut-chart";
import PageHeader from "@/components/ui/PageHeader";
import Card from "@/components/ui/Card";
import StatCard from "@/components/ui/StatCard";
import UsageTotalSummary from "@/components/usage-total-summary";
import { getAdminCostKey } from "@/lib/provider-accounts";
import FigureStrip from "@/components/ui/FigureStrip";

export const dynamic = "force-dynamic";

export default async function TeamUsagePage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const session = await auth();
  const admin = isAdminEmail(session?.user?.email);
  if (!admin && !(await isTeamLeadOfTeam(session?.user?.email, teamId))) {
    redirect("/guide");
  }

  const supabase = supabaseAdmin();

  const [{ data: team }, { data: proxyKeys }, { data: anthropicKeys }, { data: openaiKeys }] = await Promise.all([
    supabase.from("teams").select("id, name").eq("id", teamId).single(),
    supabase
      .from("api_keys")
      .select("provider_hash, label, project_id")
      .eq("team_id", teamId)
      .eq("service", "OpenRouter")
      .eq("status", "active"),
    supabase
      .from("api_keys")
      .select("provider_hash")
      .eq("team_id", teamId)
      .eq("service", "Anthropic")
      .neq("status", "revoked")
      .not("provider_hash", "is", null),
    supabase
      .from("api_keys")
      .select("provider_hash, label")
      .eq("team_id", teamId)
      .eq("service", "OpenAI")
      .neq("status", "revoked")
      .not("provider_hash", "is", null),
  ]);

  if (!team) notFound();

  const { data: anthropicUsageLogs } = await supabase
    .from("usage_logs")
    .select("cost_usd, occurred_at")
    .eq("team_id", teamId)
    .eq("provider", `Anthropic (${team.name} Workspace)`)
    .order("occurred_at", { ascending: false })
    .limit(1);
  const anthropicWorkspaceCost = anthropicUsageLogs?.[0] ? Number(anthropicUsageLogs[0].cost_usd ?? 0) : null;

  const anthropicWorkspaceId = anthropicKeys?.[0]?.provider_hash ?? null;
  let anthropicModelEntries: { model: string; costUsd: number }[] = [];
  let anthropicModelError = false;
  const anthropicAdminKeys = await getAllAnthropicAdminCostKeys();
  if (anthropicWorkspaceId && anthropicAdminKeys.length > 0) {
    try {
      const all = await fetchAnthropicCostByWorkspaceAndModelMulti(anthropicAdminKeys);
      anthropicModelEntries = all
        .filter((r) => r.workspaceId === anthropicWorkspaceId && r.costUsd > 0)
        .map((r) => ({ model: r.model, costUsd: r.costUsd }))
        .sort((a, b) => b.costUsd - a.costUsd);
    } catch {
      anthropicModelError = true;
    }
  }

  const { data: openaiUsageLogs } = await supabase
    .from("usage_logs")
    .select("provider, cost_usd, occurred_at")
    .eq("team_id", teamId)
    .eq("via", "OpenAI Project")
    .order("occurred_at", { ascending: false });
  const latestByOpenAiProvider = new Map<string, number>();
  for (const row of openaiUsageLogs ?? []) {
    if (!latestByOpenAiProvider.has(row.provider)) latestByOpenAiProvider.set(row.provider, Number(row.cost_usd ?? 0));
  }
  const openaiProjectCost =
    latestByOpenAiProvider.size > 0 ? [...latestByOpenAiProvider.values()].reduce((sum, v) => sum + v, 0) : null;

  const openaiProjectIds = (openaiKeys ?? []).map((k) => k.provider_hash).filter((v): v is string => !!v);
  let openaiModelEntries: { model: string; costUsd: number }[] = [];
  let openaiModelError = false;
  const openaiAdminKey = await getAdminCostKey("openai");
  if (openaiProjectIds.length > 0 && openaiAdminKey) {
    try {
      const all = await fetchOpenAICostByProjectAndModel(openaiAdminKey);
      const modelTotals = new Map<string, number>();
      for (const r of all) {
        if (!openaiProjectIds.includes(r.projectId) || r.costUsd <= 0) continue;
        modelTotals.set(r.model, (modelTotals.get(r.model) ?? 0) + r.costUsd);
      }
      openaiModelEntries = [...modelTotals.entries()]
        .map(([model, costUsd]) => ({ model, costUsd }))
        .sort((a, b) => b.costUsd - a.costUsd);
    } catch {
      openaiModelError = true;
    }
  }

  const modelTotals = new Map<string, { usage: number; requests: number; tokens: number }>();
  let anyKeyData = false;

  for (const key of proxyKeys ?? []) {
    if (!key.provider_hash) continue;
    try {
      const activity = await fetchKeyActivity(key.provider_hash);
      if (activity.length > 0) anyKeyData = true;
      for (const a of activity) {
        const existing = modelTotals.get(a.model) ?? { usage: 0, requests: 0, tokens: 0 };
        modelTotals.set(a.model, {
          usage: existing.usage + a.usage,
          requests: existing.requests + a.requests,
          tokens: existing.tokens + a.tokens,
        });
      }
    } catch {
    }
  }

  const entries = [...modelTotals.entries()]
    .map(([model, v]) => ({ label: model, usage: v.usage, requests: v.requests, tokens: v.tokens }))
    .sort((a, b) => b.usage - a.usage || b.requests - a.requests);
  const pie = toPieData(entries);
  const totalUsd = entries.reduce((sum, e) => sum + e.usage, 0);
  const totalRequests = entries.reduce((sum, e) => sum + e.requests, 0);
  const tokenRows = entries.map((e) => ({ label: e.label, value: e.tokens }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={<>{team.name} — usage</>}
        subtitle="Model-level usage actually called through this division's OpenRouter proxy keys over the last 30 days."
      />

      <UsageTotalSummary
        items={[
          {
            label: "Spend, last 30 days",
            rows: pie.data,
            format: pie.byRequests ? "requests" : "usd",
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

      <FigureStrip columns={3}>
        <StatCard label="Spend, last 30 days" value={formatUsd(totalUsd)} />
        <StatCard label="Requests" value={formatRequests(totalRequests)} />
        <StatCard label="Active proxy keys" value={<>{(proxyKeys ?? []).length}</>} />
        {anthropicWorkspaceCost !== null && (
          <StatCard
            label="Anthropic workspace (this month)"
            tip="Month-to-date spend called directly from code through this division's own Anthropic workspace. It runs on a key created in the console, so it is separate from the OpenRouter proxy key spend above."
            value={formatUsd(anthropicWorkspaceCost)}
          />
        )}
        {openaiProjectCost !== null && (
          <StatCard
            label="OpenAI project (this month)"
            tip="Month-to-date spend called directly from code through this division's own OpenAI project."
            value={formatUsd(openaiProjectCost)}
          />
        )}
      </FigureStrip>

      <section>
        <h2 className="text-sm font-medium mb-1">
          Usage share by model
          <HelpTip text="Cost share per model across this division's active OpenRouter proxy keys over the last 30 days. If every cost is $0 — free models, for instance — request counts are shown instead." />
        </h2>
        <Card>
          {pie.byRequests && pie.data.length > 0 && (
            <p className="text-xs text-[var(--text-faint)] mb-2">
              Every cost is $0 — free models, for instance — so request counts are shown instead.
            </p>
          )}
          {pie.data.length > 0 ? (
            <DonutChart data={pie.data} format={pie.byRequests ? "requests" : "usd"} shape="bars" />
          ) : (
            <p className="text-sm text-[var(--text-faint)]">
              {(proxyKeys ?? []).length === 0
                ? "This division has no active OpenRouter proxy keys."
                : anyKeyData
                  ? "No usage data yet."
                  : "Proxy key usage data could not be loaded."}
            </p>
          )}
        </Card>
      </section>

      {anthropicWorkspaceId && (
        <section>
          <h2 className="text-sm font-medium mb-1">
            Anthropic workspace usage by model
            <HelpTip text="This month's cost per model, called directly from code through this division's own Anthropic workspace. Figures are grouped by workspace and model." />
          </h2>
          <Card>
            {anthropicModelEntries.length > 0 ? (
              <DonutChart
                data={anthropicModelEntries.map((e) => ({ label: e.model, value: e.costUsd }))}
                format="usd"
                shape="bars"
              />
            ) : (
              <p className="text-sm text-[var(--text-faint)]">
                {anthropicModelError
                  ? "Anthropic usage data could not be loaded."
                  : "No calls have been made through this workspace yet this month."}
              </p>
            )}
          </Card>
        </section>
      )}

      {openaiProjectIds.length > 0 && (
        <section>
          <h2 className="text-sm font-medium mb-1">
            OpenAI project usage by model
            <HelpTip text="This month's cost per model, called directly from code through this division's own OpenAI project." />
          </h2>
          <Card>
            {openaiModelEntries.length > 0 ? (
              <DonutChart
                data={openaiModelEntries.map((e) => ({ label: e.model, value: e.costUsd }))}
                format="usd"
                shape="bars"
              />
            ) : (
              <p className="text-sm text-[var(--text-faint)]">
                {openaiModelError
                  ? "OpenAI usage data could not be loaded."
                  : "No calls have been made through this project yet this month."}
              </p>
            )}
          </Card>
        </section>
      )}

      {entries.length > 0 && (
        <section>
          <h2 className="text-sm font-medium mb-1">Detail by model</h2>
          <Card padded={false}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]">
                    <th className="px-4 py-3 font-medium">Model</th>
                    <th className="px-4 py-3 font-medium text-right">Spend</th>
                    <th className="px-4 py-3 font-medium text-right">Requests</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e) => (
                    <tr
                      key={e.label}
                      className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-muted)]"
                    >
                      <td className="px-4 py-3 whitespace-nowrap font-medium">{e.label}</td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">{formatUsd(e.usage)}</td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                        {formatRequests(e.requests)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </section>
      )}
    </div>
  );
}
