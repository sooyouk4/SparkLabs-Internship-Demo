import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { fetchSupabaseApiCountsByDay, fetchSupabaseApiRequestTotal } from "@/lib/supabase-usage";
import { formatKrw, SUBSCRIPTION_SECTION_TABS } from "@/lib/usage-view";
import SupabaseUsageChart from "@/components/supabase-usage-chart";
import UsageSectionTabs from "@/components/usage-section-tabs";
import { UsageSection, SyncBadge, EmptyBlock } from "@/components/usage-section";
import PageHeader from "@/components/ui/PageHeader";
import Card from "@/components/ui/Card";
import StatCard from "@/components/ui/StatCard";
import { hasProviderAccount } from "@/lib/provider-accounts";
import FigureStrip from "@/components/ui/FigureStrip";

export const dynamic = "force-dynamic";

export default async function SupabaseUsagePage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/guide");
  }

  const supabase = supabaseAdmin();
  const { data: subscriptionRows } = await supabase.from("subscriptions").select("name, monthly_cost_krw");
  const subscriptionCostKrw = (subscriptionRows ?? [])
    .filter((s) => s.name?.toLowerCase().includes("supabase"))
    .reduce((sum, s) => sum + Number(s.monthly_cost_krw ?? 0), 0);

  let requestTotal: number | null = null;
  let dailyCounts: Awaited<ReturnType<typeof fetchSupabaseApiCountsByDay>> = [];
  let error: string | null = null;
  if (!(await hasProviderAccount("supabase", "usage_key"))) {
    error = "No platform management account is registered under Settings.";
  } else {
    try {
      [requestTotal, dailyCounts] = await Promise.all([fetchSupabaseApiRequestTotal(), fetchSupabaseApiCountsByDay(undefined, "7day")]);
    } catch (err) {
      error = String(err instanceof Error ? err.message : err);
    }
  }
  const chartData = dailyCounts.map((d) => ({
    timestamp: d.timestamp,
    auth: d.totalAuthRequests,
    realtime: d.totalRealtimeRequests,
    rest: d.totalRestRequests,
    storage: d.totalStorageRequests,
  }));
  const weekTotal = chartData.reduce((sum, d) => sum + d.auth + d.realtime + d.rest + d.storage, 0);

  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="Supabase" subtitle="Subscription cost from the corporate card, plus activity levels." />
      <UsageSectionTabs items={SUBSCRIPTION_SECTION_TABS} />

      <FigureStrip columns={3}>
        <StatCard
          label="Subscription cost"
          value={subscriptionCostKrw > 0 ? formatKrw(subscriptionCostKrw) : "-"}
          sub="Corporate card, flat monthly rate"
        />
        <StatCard
          label="Requests this billing cycle"
          value={requestTotal !== null ? <>{requestTotal.toLocaleString("en-US")}</> : "-"}
          sub="Live from the management API"
          tip="There is no API that reports the billed amount directly, so this shows the cumulative API request count for the current billing cycle instead."
        />
        <StatCard
          label="Requests, last 7 days"
          value={chartData.length > 0 ? <>{weekTotal.toLocaleString("en-US")}</> : "-"}
          sub="Auth, realtime, REST and storage combined"
        />
      </FigureStrip>

      <UsageSection
        title="Activity"
        hint="Requests per service, per day"
        source={chartData.length > 0 ? <SyncBadge label="Last 7 days" /> : null}
      >
        {error ? (
          <Card>
            <p className="text-sm text-[var(--alarm)]">{error}</p>
          </Card>
        ) : chartData.length === 0 ? (
          <EmptyBlock
            what="aggregated requests"
            how="The management API is connected but there are no requests in the last seven days. Check whether the project is actually being called."
          />
        ) : (
          <Card>
            <SupabaseUsageChart data={chartData} />
          </Card>
        )}
      </UsageSection>
    </div>
  );
}
