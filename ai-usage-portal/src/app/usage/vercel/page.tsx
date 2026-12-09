import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { formatUsd } from "@/lib/sample-data";
import { fetchVercelDailyCosts, fetchVercelDeploymentCounts } from "@/lib/vercel";
import { SUBSCRIPTION_SECTION_TABS } from "@/lib/usage-view";
import VercelCostChart from "@/components/vercel-cost-chart";
import VercelDeploymentChart from "@/components/vercel-deployment-chart";
import UsageSectionTabs from "@/components/usage-section-tabs";
import { UsageSection, SyncBadge, EmptyBlock } from "@/components/usage-section";
import PageHeader from "@/components/ui/PageHeader";
import Card from "@/components/ui/Card";
import StatCard from "@/components/ui/StatCard";
import { hasProviderAccount } from "@/lib/provider-accounts";
import FigureStrip from "@/components/ui/FigureStrip";

export const dynamic = "force-dynamic";

export default async function VercelUsagePage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/guide");
  }

  const supabase = supabaseAdmin();
  const { data: vercelLogs } = await supabase
    .from("usage_logs")
    .select("cost_usd, occurred_at")
    .eq("provider", "Vercel")
    .order("occurred_at", { ascending: false })
    .limit(1);
  const monthCost = vercelLogs?.[0] ? Number(vercelLogs[0].cost_usd ?? 0) : null;

  let dailyCosts: Awaited<ReturnType<typeof fetchVercelDailyCosts>> = [];
  let chartError: string | null = null;
  let deploymentCounts: Awaited<ReturnType<typeof fetchVercelDeploymentCounts>> = [];
  let deployError: string | null = null;
  if (!(await hasProviderAccount("vercel", "usage_key"))) {
    chartError = "No hosting platform account is registered under Settings.";
    deployError = chartError;
  } else {
    try {
      dailyCosts = await fetchVercelDailyCosts();
    } catch (err) {
      chartError = String(err instanceof Error ? err.message : err);
    }
    try {
      deploymentCounts = await fetchVercelDeploymentCounts(30);
    } catch (err) {
      deployError = String(err instanceof Error ? err.message : err);
    }
  }
  const deployTotal = deploymentCounts.reduce((sum, d) => sum + d.count, 0);
  const busiestDay = [...deploymentCounts].sort((a, b) => b.count - a.count)[0] ?? null;

  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="Vercel" subtitle="Cost synced from the billing API, plus deployment activity." />
      <UsageSectionTabs items={SUBSCRIPTION_SECTION_TABS} />

      <FigureStrip columns={3}>
        <StatCard
          label="Billed this month"
          value={monthCost !== null ? formatUsd(monthCost) : "-"}
          sub={monthCost !== null ? "Synced from the billing API" : "No synced data yet"}
        />
        <StatCard
          label="Deployments, last 30 days"
          value={deploymentCounts.length > 0 ? <>{deployTotal.toLocaleString("en-US")}</> : "-"}
          sub="An activity measure, unrelated to billing"
        />
        <StatCard
          label="Busiest deployment day"
          value={busiestDay ? <>{busiestDay.count.toLocaleString("en-US")}</> : "-"}
          sub={busiestDay ? busiestDay.date : "No deployments in the last 30 days"}
        />
      </FigureStrip>

      <UsageSection
        title="Daily charges"
        hint="Cost by day, this month"
        source={dailyCosts.length > 0 ? <SyncBadge label="This month" /> : null}
      >
        {chartError ? (
          <Card>
            <p className="text-sm text-[var(--alarm)]">{chartError}</p>
          </Card>
        ) : dailyCosts.length === 0 ? (
          <EmptyBlock what="charges this month" how="Usage usually stays within the free allowance, so this is most often $0." />
        ) : (
          <Card>
            <VercelCostChart data={dailyCosts} />
          </Card>
        )}
      </UsageSection>

      <UsageSection
        title="Deployment activity"
        hint="Deployments per day, last 30 days"
        source={deploymentCounts.length > 0 ? <SyncBadge label="Last 30 days" /> : null}
      >
        {deployError ? (
          <Card>
            <p className="text-sm text-[var(--alarm)]">{deployError}</p>
          </Card>
        ) : deploymentCounts.length === 0 ? (
          <EmptyBlock what="deployments in the last 30 days" />
        ) : (
          <Card>
            <VercelDeploymentChart data={deploymentCounts} />
          </Card>
        )}
      </UsageSection>
    </div>
  );
}
