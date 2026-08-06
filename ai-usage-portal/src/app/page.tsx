import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { canViewInsights, isAdminEmail } from "@/lib/admins";
import { formatUsd } from "@/lib/sample-data";
import { supabaseAdmin } from "@/lib/supabase";
import { detectAllAnomalies, detectLimitAlerts } from "@/lib/reports";
import HelpTip from "@/components/help-tip";
import { CHART_COLORS } from "@/lib/chart-colors";
import { getTeamTokenTotals } from "@/lib/team-usage";
import { getAdoptionSummary } from "@/lib/adoption";
import { getCompanyModelUsage } from "@/lib/company-models";
import PageHeader from "@/components/ui/PageHeader";
import Badge from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import Sparkline from "@/components/ui/Sparkline";
import StatCard from "@/components/ui/StatCard";
import DonutChart from "@/components/donut-chart";
import { getTeamSpend } from "@/lib/team-spend";
import { getTimeSavedSummary } from "@/lib/time-saved-summary";
import { paidTotal, providerTotalsInRange, providersMissingCost } from "@/lib/usage-totals";
import { describeFxRate } from "@/lib/fx";

export const dynamic = "force-dynamic";

function formatKrw(n: number) {
  return `₩${Math.round(n).toLocaleString("en-US")}`;
}

export default async function DashboardPage() {
  const session = await auth();
  if (!canViewInsights(session?.user?.email)) {
    redirect("/guide");
  }
  const isOperator = isAdminEmail(session?.user?.email);

  const supabase = supabaseAdmin();
  const [
    { data: usageLogs },
    { data: subs },
    { data: projects },
    { data: emergencyKeys },
    { data: awaitingKeys },
    anomalies,
    limitAlerts,
    teamTokenTotals,
    adoption,
    companyModels,
    timeSaved,
  ] = await Promise.all([
    supabase.from("usage_logs").select("provider, cost_usd, occurred_at"),
    supabase.from("subscriptions").select("name, team_id, monthly_cost_krw"),
    supabase.from("projects").select("id, approval_status, estimated_savings_krw"),
    supabase.from("api_keys").select("id").eq("is_emergency", true).eq("emergency_confirmed", false),
    supabase.from("api_keys").select("id").eq("status", "awaiting_key"),
    detectAllAnomalies(),
    detectLimitAlerts(),
    getTeamTokenTotals(),
    getAdoptionSummary(),
    getCompanyModelUsage(),
    getTimeSavedSummary(),
  ]);

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const nextMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const prevMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const daysInMonth = Math.round((nextMonthStart.getTime() - monthStart.getTime()) / 86400000);
  const daysElapsed = Math.max(1, Math.ceil((now.getTime() - monthStart.getTime()) / 86400000));

  const rows = usageLogs ?? [];
  const currentMonthByProvider = providerTotalsInRange(rows, monthStart, nextMonthStart);
  const prevMonthByProvider = providerTotalsInRange(rows, prevMonthStart, monthStart);

  const usageTotal = paidTotal(currentMonthByProvider);
  const prevUsageTotal = paidTotal(prevMonthByProvider);
  const missingCostNow = providersMissingCost(currentMonthByProvider);
  const missingCostPrev = providersMissingCost(prevMonthByProvider);
  const subTotal = (subs ?? []).reduce((sum, s) => sum + Number(s.monthly_cost_krw ?? 0), 0);

  const momDeltaPct =
    prevMonthByProvider.size > 0 && prevUsageTotal > 0
      ? ((usageTotal - prevUsageTotal) / prevUsageTotal) * 100
      : null;
  const forecastUsd = (usageTotal / daysElapsed) * daysInMonth;

  const dailyUsageUsd: number[] = [];
  for (let d = new Date(monthStart); d <= now; d = new Date(d.getTime() + 86400000)) {
    const dayEnd = new Date(d.getTime() + 86400000);
    const byProvThatDay = providerTotalsInRange(rows, monthStart, dayEnd);
    if (byProvThatDay.size === 0) continue;
    dailyUsageUsd.push(paidTotal(byProvThatDay));
  }

  const totalSavingsKrw = (projects ?? [])
    .filter((p) => p.approval_status === "approved")
    .reduce((sum, p) => sum + Number(p.estimated_savings_krw ?? 0), 0);

  const teamSpend = await getTeamSpend(teamTokenTotals);

  const pendingProjectsCount = (projects ?? []).filter((p) => p.approval_status === "pending").length;
  const unconfirmedEmergencyCount = emergencyKeys?.length ?? 0;
  const awaitingKeyCount = awaitingKeys?.length ?? 0;
  const actionCount =
    pendingProjectsCount +
    unconfirmedEmergencyCount +
    anomalies.length +
    limitAlerts.length +
    awaitingKeyCount;

  const heroInsight =
    momDeltaPct === null
      ? null
      : momDeltaPct <= 0
        ? <>API spend is down {Math.abs(momDeltaPct).toFixed(0)}% on last month</>
        : <>API spend is up {momDeltaPct.toFixed(0)}% on last month</>;

  const topTeams = teamSpend.teams.slice(0, 5);
  const teamBarValue = (t: (typeof topTeams)[number]) => t.combinedKrw ?? t.usageUsd;
  const teamBarMax = Math.max(...topTeams.map(teamBarValue), 1);

  const subscriptionKrwByName = new Map<string, number>();
  for (const s of subs ?? []) {
    const krw = Number(s.monthly_cost_krw ?? 0);
    if (krw <= 0) continue;
    subscriptionKrwByName.set(s.name, (subscriptionKrwByName.get(s.name) ?? 0) + krw);
  }
  const subscriptionPieData = [...subscriptionKrwByName.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Dashboard"
        subtitle="Division spend comes from corporate card records; API spend is synced from the Anthropic, OpenAI and OpenRouter accounts"
      />

      {isOperator && actionCount > 0 && (
        <Card tone="warning" padded={false}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2 px-4 py-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-amber-700 dark:text-amber-400 mr-1">
              Needs attention
            </span>
            {[
              { n: pendingProjectsCount, label: "Projects awaiting approval", href: "/admin/approvals", tone: "warning" as const },
              { n: unconfirmedEmergencyCount, label: "Unreviewed emergency issues", href: "/admin/approvals", tone: "danger" as const },
              { n: anomalies.length, label: "Suspected usage anomalies", href: "/reports", tone: "danger" as const },
              { n: limitAlerts.length, label: "Keys at or near their limit", href: "/admin/approvals", tone: "warning" as const },
              { n: awaitingKeyCount, label: "Keys awaiting registration", href: "/admin/approvals", tone: "warning" as const },
            ]
              .filter((a) => a.n > 0)
              .map((a) => (
                <Link key={a.label} href={a.href} className="group">
                  <Badge tone={a.tone} dot className="group-hover:brightness-95 transition-[filter]">
                    {a.label} <span className="tabular-nums font-semibold">{a.n}</span>
                  </Badge>
                </Link>
              ))}
          </div>
        </Card>
      )}

      <div className="relative overflow-hidden rounded-2xl px-6 py-7 text-white shadow-[var(--shadow-md)]">
        <div
          className="absolute inset-0"
          style={{ background: `linear-gradient(135deg, ${CHART_COLORS[0]} 0%, #1b3fb0 55%, #14246b 100%)` }}
        />
        <div
          className="absolute inset-0 opacity-70"
          style={{ background: "radial-gradient(120% 90% at 85% -10%, rgba(255,255,255,0.28), transparent 60%)" }}
        />

        <div className="relative flex flex-wrap items-end justify-between gap-8">
          <div className="min-w-0">
            <div className="flex flex-wrap gap-x-14 gap-y-6">
              <div>
                <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-white/75">
                  <span>API spend this month</span>
                  <HelpTip text="Actual token spend, synced daily from the Anthropic, OpenAI and OpenRouter accounts. It is billed in dollars and shown in dollars — converting to won would make the figure move whenever the exchange rate moves, even with no usage at all." />
                </div>
                <div className="text-[38px] sm:text-[48px] leading-[1.05] font-semibold tracking-[-0.03em] mt-2.5 tabular-nums">
                  {formatUsd(usageTotal)}
                </div>
                {heroInsight && (
                  <div className="mt-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 ring-1 ring-inset ring-white/25 px-3 py-1.5 text-[13px] font-medium backdrop-blur-sm">
                      <svg
                        width="9"
                        height="9"
                        viewBox="0 0 8 8"
                        aria-hidden="true"
                        className={momDeltaPct !== null && momDeltaPct <= 0 ? "rotate-180" : ""}
                      >
                        <path d="M4 1L7.5 6.5H0.5L4 1Z" fill="currentColor" />
                      </svg>
                      {heroInsight}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-white/75">
                  <span>Subscriptions this month</span>
                  <HelpTip text="Services billed at a flat monthly rate regardless of usage. Taken from corporate card records, so these are actual amounts in won." />
                </div>
                <div className="text-[38px] sm:text-[48px] leading-[1.05] font-semibold tracking-[-0.03em] mt-2.5 tabular-nums">
                  {formatKrw(subTotal)}
                </div>
                <div className="mt-3">
                  <Link
                    href="/subscriptions"
                    className="inline-flex items-center rounded-full bg-white/15 ring-1 ring-inset ring-white/25 px-3 py-1.5 text-[13px] font-medium backdrop-blur-sm hover:bg-white/25 transition-colors"
                  >
                    View subscriptions →
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {dailyUsageUsd.length > 0 && (
            <div className="flex flex-col items-end gap-2">
              <Sparkline points={dailyUsageUsd} tone="onColor" />
              <span className="text-[11px] tracking-wide text-white/65">Cumulative API spend by day, this month</span>
            </div>
          )}
        </div>
      </div>

      {anomalies.length > 0 && (
        <Card tone="warning" padded={false}>
          <ul className="divide-y divide-amber-500/15">
            {anomalies.slice(0, 3).map((a, i) => (
              <li key={i} className="flex items-start justify-between gap-4 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <div className="font-medium text-[var(--text-strong)] truncate">
                    {a.teamName}
                    {a.projectName ? ` · ${a.projectName}` : ""}
                    <span className="ml-1.5 font-normal text-[var(--text-faint)]">{a.label}</span>
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">{a.reason}</div>
                </div>
                <Link
                  href="/reports"
                  className="shrink-0 text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap self-center"
                >
                  Review →
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {[...new Set([...missingCostNow, ...missingCostPrev])].length > 0 && (
        <Card tone="warning">
          <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-strong)]">
            Some accounts are missing amounts — the totals below are understated
          </h3>
          <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
            {[...new Set([...missingCostNow, ...missingCostPrev])].join(", ")} — usage was recorded but no
            amount was. This happens when a console CSV is uploaded without its cost column. Re-export the
            file with the cost field included and upload it again to fill the gap.
          </p>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatCard
          label="Forecast API spend, end of month"
          tip={
            <>
              The average daily API spend so far, projected across all {daysInMonth} days of this month.
              Subscriptions are excluded — they are a flat monthly amount, so there is nothing to forecast.
            </>
          }
          value={formatUsd(forecastUsd)}
          sub={<>Based on {daysElapsed} of {daysInMonth} days elapsed</>}
        />
        <StatCard
          label="Estimated savings to date"
          tip="The sum of the savings figures entered by each project owner. These are self-reported rather than calculated or verified by the portal, which is worth bearing in mind when reading them next to actual spend."
          value={formatKrw(totalSavingsKrw)}
          sub="Self-reported by owners · unverified"
        />
        <StatCard
          label="API spend last month"
          tip="Last month's actual token spend, aggregated the same way. Dollars are compared against dollars, so exchange rate movement cannot distort the comparison."
          value={formatUsd(prevUsageTotal)}
          sub={
            missingCostPrev.length > 0
              ? "Some account amounts are missing — this is understated"
              : prevMonthByProvider.size > 0
                ? "Comparison baseline"
                : "No data"
          }
          subTone={missingCostPrev.length > 0 ? "danger" : undefined}
        />
        <StatCard
          label="Time saved this month"
          tip="Activity recorded in the member analytics export — conversations, coding sessions, pull requests — converted using a per-task duration. Adjusting those durations on the Claude usage screen changes this figure too."
          value={timeSaved ? <>{timeSaved.totalHours.toFixed(1)} hrs</> : "-"}
          sub={timeSaved ? timeSaved.month : "Member analytics upload required"}
        />
        </div>

        <Card>
          <div className="flex items-center gap-1 mb-4">
            <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-strong)]">
              Top 5 divisions by spend, this month
            </h3>
            <HelpTip
              text={
                <>
                  APIs are billed in dollars and subscriptions on a corporate card in won, so the currencies
                  differ. Each is shown as billed; the combined figure in brackets is an estimate converted at
                  a reference rate ({describeFxRate(teamSpend.fx)}) and may differ from the actual statement.
                </>
              }
            />
          </div>
          {topTeams.length > 0 ? (
            <div className="flex flex-col gap-3.5">
              {topTeams.map((t) => (
                <div key={t.teamId} className="flex flex-col gap-1.5 group">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <Link
                      href={`/usage/team/${t.teamId}`}
                      className="font-medium text-[var(--text-strong)] truncate group-hover:text-[var(--accent)] transition-colors"
                    >
                      {t.teamName}
                    </Link>
                    <span className="flex items-baseline gap-2 shrink-0 tabular-nums">
                      <span className="text-[var(--text-muted)]">
                        {formatUsd(t.usageUsd)}
                        {t.subscriptionKrw > 0 && (
                          <span className="text-[var(--text-faint)]"> + {formatKrw(t.subscriptionKrw)}</span>
                        )}
                      </span>
                      {t.combinedKrw !== null && (
                        <span className="text-[11px] text-[var(--text-faint)]">≈{formatKrw(t.combinedKrw)}</span>
                      )}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-500"
                      style={{ width: `${Math.max((teamBarValue(t) / teamBarMax) * 100, 2)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--text-faint)]">No division usage data yet.</p>
          )}
        </Card>

      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="flex flex-col">
          <h3 className="flex items-center gap-1 text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-strong)] mb-4">
            <span>API spend by platform</span>
            <HelpTip text="OpenRouter (last 30 days), Anthropic workspaces (this month) and OpenAI (this month), combined at the platform level. The breakdown by individual model is on the Usage screens in the sidebar." />
          </h3>
          <div className="flex-1 flex items-center justify-center">
            {companyModels.costByPlatform.length > 0 ? (
              <DonutChart data={companyModels.costByPlatform} format="usd" shape="pie" />
            ) : (
              <p className="text-sm text-[var(--text-faint)]">No API usage data yet.</p>
            )}
          </div>
          {companyModels.openAiUnavailable && (
            <p className="text-xs text-[var(--text-faint)] mt-3">
              OpenAI spend could not be loaded, so it is missing from this chart.
            </p>
          )}
        </Card>

        <Card className="flex flex-col">
          <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-strong)] mb-4">
            Subscription share (KRW, corporate card)
          </h3>
          <div className="flex-1 flex items-center justify-center">
            <DonutChart data={subscriptionPieData} format="krw" shape="pie" />
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h3 className="flex items-center gap-1 text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-strong)]">
              <span>Adoption</span>
              <HelpTip
                text={
                  adoption.memberBased
                    ? "Measured per person from the uploaded member analytics export. Anyone holding a seat who never used it is counted as an idle seat."
                    : "Based on records of keys being copied from the portal. Actual API calls are only aggregated per project, never per person, so this is closer to a trace of activity than a precise usage figure. Uploading the member analytics export replaces it with measured data."
                }
              />
            </h3>
            <p className="text-xs text-[var(--text-faint)] mt-1">
              {adoption.memberBased ? (
                <>{adoption.memberBased.month} member analytics · measured seat usage</>
              ) : (
                <>Last {adoption.windowDays} days · based on key-copy records, so it may differ from actual usage</>
              )}
            </p>
          </div>
          <Badge tone={adoption.memberBased ? "success" : "neutral"}>
            {adoption.memberBased ? "Measured" : "Indicative"}
          </Badge>
        </div>

        <div className="grid grid-cols-3 gap-4 mt-5 pt-5 border-t border-[var(--border)]">
          <div>
            <div className="text-[26px] leading-none font-semibold tracking-[-0.025em] tabular-nums text-[var(--text-strong)]">
              {adoption.memberBased ? adoption.memberBased.activeCount : adoption.activeUserCount}
              {adoption.memberBased && (
                <span className="text-sm font-medium text-[var(--text-faint)]">/{adoption.memberBased.seatCount}</span>
              )}
              {!adoption.memberBased && <span className="text-sm font-medium text-[var(--text-faint)] ml-0.5">people</span>}
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-2">
              {adoption.memberBased ? "People who used a seat" : "People who took out a key"}
            </div>
          </div>
          <div>
            <div className="text-[26px] leading-none font-semibold tracking-[-0.025em] tabular-nums text-[var(--text-strong)]">
              {adoption.teams.length - adoption.idleTeams.length}
              <span className="text-sm font-medium text-[var(--text-faint)]">/{adoption.teams.length}</span>
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-2">Active divisions</div>
          </div>
          <div>
            <div
              className={`text-[26px] leading-none font-semibold tracking-[-0.025em] tabular-nums ${
                adoption.idleTeams.length > 0 ? "text-amber-600 dark:text-amber-400" : "text-[var(--text-strong)]"
              }`}
            >
              {adoption.idleTeams.length}
              <span className="text-sm font-medium text-[var(--text-faint)] ml-0.5" />
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-2">Divisions with no activity</div>
          </div>
        </div>

        {adoption.memberBased && adoption.memberBased.idleCount > 0 && (
          <p className="text-xs leading-relaxed text-[var(--text-muted)] mt-4 rounded-lg bg-amber-500/[0.07] px-3 py-2.5">
            Holds a seat but did not use it at all in this period —{" "}
            <span className="font-medium text-[var(--text-strong)]">
              {adoption.memberBased.idleNames.join(", ")}
            </span>
          </p>
        )}

        {!adoption.memberBased && adoption.idleTeams.length > 0 && (
          <p className="text-xs leading-relaxed text-[var(--text-muted)] mt-4 rounded-lg bg-amber-500/[0.07] px-3 py-2.5">
            Divisions with no key-copy activity in the last {adoption.windowDays} days —{" "}
            <span className="font-medium text-[var(--text-strong)]">
              {adoption.idleTeams.map((t) => t.teamName).join(", ")}
            </span>
          </p>
        )}

        {adoption.teams.some((t) => t.copyCount > 0) && (
          <div className="mt-4 flex flex-col">
            {adoption.teams
              .filter((t) => t.copyCount > 0)
              .slice(0, 5)
              .map((t) => (
                <div
                  key={t.teamId}
                  className="flex items-center justify-between gap-3 text-sm py-2 border-b border-[var(--border)] last:border-0"
                >
                  <Link
                    href={`/usage/team/${t.teamId}`}
                    className="text-[var(--text-strong)] hover:text-[var(--accent)] transition-colors truncate"
                  >
                    {t.teamName}
                  </Link>
                  <span className="text-xs text-[var(--text-muted)] shrink-0 tabular-nums">
                    {t.activeUsers} people · {t.copyCount} copies
                  </span>
                </div>
              ))}
          </div>
        )}
      </Card>
    </div>
  );
}
