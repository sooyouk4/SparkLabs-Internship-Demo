import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { formatKrw, groupIntoLatestMonthUsage, SUBSCRIPTION_SECTION_TABS } from "@/lib/usage-view";
import { CLAUDE_CODE_ANALYTICS_PROVIDER } from "@/lib/claude-usage-constants";
import ClaudeCodeActivityCard from "@/components/claude-code-activity-card";
import MemberUsageTable from "@/components/member-usage-table";
import TimeSavedCard from "@/components/time-saved-card";
import { getTimeSavedSummary } from "@/lib/time-saved-summary";
import type { MemberAnalyticsPreview } from "@/app/subscription-usage/upload/member-analytics-actions";
import type { ClaudeCodeActivityPreview } from "@/app/subscription-usage/upload/claude-code-activity-actions";
import UsageSectionTabs from "@/components/usage-section-tabs";
import { UsageSection as Section, CsvBadge, EmptyBlock as GenericEmptyBlock } from "@/components/usage-section";
import ModelUsageAgentFilter from "@/components/model-usage-agent-filter";
import PageHeader from "@/components/ui/PageHeader";
import Card from "@/components/ui/Card";
import Badge from "@/components/ui/Badge";
import StatCard from "@/components/ui/StatCard";
import Button from "@/components/ui/Button";

export const dynamic = "force-dynamic";

const UPLOAD_HREF = "/subscription-usage/upload";

function EmptyBlock({ what }: { what: string }) {
  return (
    <GenericEmptyBlock
      what={what}
      how={
        <>
          <Link href={UPLOAD_HREF} className="font-medium text-[var(--accent)] hover:underline">
            Usage upload
          </Link>
          {" "}— upload the CSV exported from claude.ai &gt; Settings &gt; Analytics to fill this in.
        </>
      }
    />
  );
}

export default async function ClaudeUsagePage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/guide");
  }

  const supabase = supabaseAdmin();
  const [
    { data: subscriptionRows },
    { data: activitySettings },
    { data: analyticsRows },
    { data: memberSettings },
    timeSaved,
  ] = await Promise.all([
    supabase.from("subscriptions").select("name, monthly_cost_krw"),
    supabase
      .from("portal_settings")
      .select("key, value")
      .like("key", "claude_code_activity:%")
      .order("key", { ascending: false })
      .limit(1),
    supabase
      .from("usage_logs")
      .select("model, tokens_in, tokens_out, cost_usd, occurred_at, via")
      .eq("provider", CLAUDE_CODE_ANALYTICS_PROVIDER)
      .order("occurred_at", { ascending: true }),
    supabase
      .from("portal_settings")
      .select("key, value")
      .like("key", "member_analytics:%")
      .order("key", { ascending: false })
      .limit(1),
    getTimeSavedSummary(),
  ]);

  const memberAnalytics: MemberAnalyticsPreview | null = memberSettings?.[0]?.value
    ? (JSON.parse(memberSettings[0].value) as MemberAnalyticsPreview)
    : null;

  const subscriptionCostKrw = (subscriptionRows ?? [])
    .filter((s) => ["claude", "anthropic"].some((kw) => s.name?.toLowerCase().includes(kw)))
    .reduce((sum, s) => sum + Number(s.monthly_cost_krw ?? 0), 0);

  const claudeCodeActivity: ClaudeCodeActivityPreview | null = activitySettings?.[0]?.value
    ? (JSON.parse(activitySettings[0].value) as ClaudeCodeActivityPreview)
    : null;
  const claudeCodeAnalytics = groupIntoLatestMonthUsage(analyticsRows ?? []);

  return (
    <div className="flex flex-col gap-7">
      <PageHeader
        title="Claude"
        subtitle="Subscription cost from the corporate card, plus Claude Code activity and usage."
        action={
          <Link href={UPLOAD_HREF}>
            <Button type="button" variant="secondary" size="sm">
              Upload Claude usage
            </Button>
          </Link>
        }
      />
      <UsageSectionTabs items={SUBSCRIPTION_SECTION_TABS} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Subscription cost"
          value={subscriptionCostKrw > 0 ? formatKrw(subscriptionCostKrw) : "-"}
          sub="Corporate card, flat monthly rate"
        />
        <StatCard
          label="Active seats"
          value={memberAnalytics ? <>{memberAnalytics.activeCount}/{memberAnalytics.seatCount}</> : "-"}
          sub={
            memberAnalytics
              ? memberAnalytics.idleCount > 0
                ? <>{memberAnalytics.idleCount} people never used it</>
                : "All seats in use"
              : "Member analytics upload required"
          }
          subTone={memberAnalytics && memberAnalytics.idleCount > 0 ? "danger" : undefined}
          tip="People with any activity in this period, against the total number of seats. Taken from the member analytics export, so it is measured rather than estimated."
        />
        <StatCard
          label="Estimated time saved"
          value={timeSaved ? <>{timeSaved.totalHours.toFixed(1)} hrs</> : "-"}
          sub={timeSaved ? <>Based on {timeSaved.month} activity</> : "Member analytics upload required"}
          tip="Adjusting the per-task durations under 'Adoption impact' below changes this figure too. The defaults are deliberately conservative."
        />
      </div>

      <Section
        title="Adoption impact"
        hint="Time saved, derived from activity counts"
        source={timeSaved ? <CsvBadge month={timeSaved.month} /> : null}
      >
        {timeSaved ? (
          <TimeSavedCard counts={timeSaved.counts} month={timeSaved.month} initialRates={timeSaved.rates} />
        ) : (
          <EmptyBlock what="activity data to calculate time saved from" />
        )}
      </Section>

      <Section
        title="By person"
        hint="Who is using it, and how much"
        source={memberAnalytics ? <CsvBadge month={memberAnalytics.month} /> : null}
      >
        {memberAnalytics ? (
          <MemberUsageTable data={memberAnalytics} showSummary={false} />
        ) : (
          <EmptyBlock what="per-person usage records" />
        )}
      </Section>

      <Section
        title="Coding activity"
        hint="Claude Code activity — pull requests, coding sessions and so on"
        source={claudeCodeActivity ? <CsvBadge month={claudeCodeActivity.month} /> : null}
      >
        {claudeCodeActivity ? (
          <ClaudeCodeActivityCard data={claudeCodeActivity} />
        ) : (
          <EmptyBlock what="a Claude Code activity report" />
        )}
      </Section>

      <Section
        title="Claude Code spend"
        hint="By model, by day — hover a bar to see token counts"
        source={
          claudeCodeAnalytics.month ? (
            <Badge tone="success">Synced · {claudeCodeAnalytics.month}</Badge>
          ) : null
        }
      >
        {claudeCodeAnalytics.month ? (
          <Card>
            <ModelUsageAgentFilter
              agents={claudeCodeAnalytics.agents}
              allData={claudeCodeAnalytics.allData}
              dataByAgent={claudeCodeAnalytics.byAgent}
              metric="usd"
            />
          </Card>
        ) : (
          <Card>
            <p className="text-sm text-[var(--text-muted)]">
              No spend recorded yet. These figures are pulled automatically, one day at a time, from the
              Claude Code analytics API each night — they are unrelated to the CSV upload above.
            </p>
            <p className="text-xs text-[var(--text-faint)] mt-2 leading-relaxed">
              If it stays empty there are three possibilities: there was no Claude Code use in the period, no
              administrator key is registered, or the organisation account cannot reach this API yet. The raw
              response at <code className="font-mono">/api/sync/claude-code?debug=1</code> tells you which.
            </p>
          </Card>
        )}
      </Section>
    </div>
  );
}
