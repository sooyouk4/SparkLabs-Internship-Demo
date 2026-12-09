import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { formatKrw, SUBSCRIPTION_SECTION_TABS } from "@/lib/usage-view";
import UsageSectionTabs from "@/components/usage-section-tabs";
import { UsageSection, SyncBadge, EmptyBlock } from "@/components/usage-section";
import PageHeader from "@/components/ui/PageHeader";
import Card from "@/components/ui/Card";
import StatCard from "@/components/ui/StatCard";
import FigureStrip from "@/components/ui/FigureStrip";

export const dynamic = "force-dynamic";

export default async function FirefliesUsagePage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/guide");
  }

  const supabase = supabaseAdmin();
  const [{ data: subscriptionRows }, { data: firefliesLogs }] = await Promise.all([
    supabase.from("subscriptions").select("name, monthly_cost_krw"),
    supabase
      .from("usage_logs")
      .select("via, tokens_in, tokens_out, occurred_at")
      .eq("provider", "Fireflies")
      .order("occurred_at", { ascending: false }),
  ]);

  const subscriptionCostKrw = (subscriptionRows ?? [])
    .filter((s) => s.name?.toLowerCase().includes("fireflies"))
    .reduce((sum, s) => sum + Number(s.monthly_cost_krw ?? 0), 0);

  const latestDate = firefliesLogs?.[0]?.occurred_at.slice(0, 10) ?? null;
  const latestRows = (firefliesLogs ?? []).filter((r) => r.occurred_at.slice(0, 10) === latestDate);
  const sorted = [...latestRows].sort((a, b) => Number(b.tokens_in ?? 0) - Number(a.tokens_in ?? 0));
  const totalMinutes = latestRows.reduce((sum, r) => sum + Number(r.tokens_in ?? 0), 0);
  const totalTranscripts = latestRows.reduce((sum, r) => sum + Number(r.tokens_out ?? 0), 0);
  const activeUsers = latestRows.filter((r) => Number(r.tokens_in ?? 0) > 0).length;

  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="Fireflies" subtitle="Subscription cost from the corporate card, plus minutes used per person. Cost and seat counts are not available through the API." />
      <UsageSectionTabs items={SUBSCRIPTION_SECTION_TABS} />

      <FigureStrip columns={3}>
        <StatCard
          label="Subscription cost"
          value={subscriptionCostKrw > 0 ? formatKrw(subscriptionCostKrw) : "-"}
          sub="Corporate card, flat monthly rate"
        />
        <StatCard
          label="People using it"
          value={activeUsers > 0 ? <>{activeUsers}</> : "-"}
          sub="People who recorded at least once"
          tip="The Fireflies API does not report seat counts, so this cannot be shown as a proportion. It counts only the people who actually used it."
        />
        <StatCard
          label="Cumulative minutes used"
          value={totalMinutes > 0 ? <>{totalMinutes.toLocaleString("en-US")} min</> : "-"}
          sub={totalTranscripts > 0 ? <>{totalTranscripts.toLocaleString("en-US")} transcripts</> : "No records yet"}
        />
      </FigureStrip>

      <UsageSection
        title="By person"
        hint="Who is using it, and how much"
        source={latestDate ? <SyncBadge label={<>{latestDate} snapshot</>} /> : null}
      >
        {sorted.length === 0 ? (
          <EmptyBlock
            what="synced usage records"
            how="Check that a Fireflies workspace account is registered under Settings. Once it is, a cumulative snapshot is recorded each day."
          />
        ) : (
          <Card>
            <div className="flex flex-col gap-2">
              {sorted.map((r) => (
                <div key={r.via} className="flex items-center justify-between gap-4 text-sm">
                  <span className="text-[var(--text-strong)] min-w-0 break-words">{r.via}</span>
                  <span className="font-medium tabular-nums whitespace-nowrap">
                    {Number(r.tokens_in ?? 0).toLocaleString("en-US")} min · {Number(r.tokens_out ?? 0).toLocaleString("en-US")} transcripts
                  </span>
                </div>
              ))}
            </div>
          </Card>
        )}
      </UsageSection>
    </div>
  );
}
