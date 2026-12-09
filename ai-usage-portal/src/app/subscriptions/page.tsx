import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { canViewInsights } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import HelpTip from "@/components/help-tip";
import SubscriptionTable, { type SubscriptionRow } from "@/components/subscription-table";
import type { SubscriptionUsageEntry } from "@/components/subscription-usage-viewer-modal";
import PageHeader from "@/components/ui/PageHeader";
import StatCard from "@/components/ui/StatCard";
import Button from "@/components/ui/Button";
import FigureStrip from "@/components/ui/FigureStrip";

export const dynamic = "force-dynamic";

function formatKrw(n: number) {
  return `₩${n.toLocaleString("en-US")}`;
}

export default async function SubscriptionsPage() {
  const session = await auth();
  if (!canViewInsights(session?.user?.email)) {
    redirect("/guide");
  }

  const supabase = supabaseAdmin();
  const [{ data: subscriptions }, { data: teams }, { data: projects }, { data: subUsageLogs }] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("id, name, category, team_id, monthly_cost_krw")
      .order("monthly_cost_krw", { ascending: false }),
    supabase.from("teams").select("id, name"),
    supabase.from("projects").select("id, name, team_id"),
    supabase
      .from("subscription_usage_log")
      .select("subscription_id, project_id, used_by, purpose, used_at")
      .order("used_at", { ascending: false }),
  ]);

  const teamNameById = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const rows: SubscriptionRow[] = (subscriptions ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    category: s.category,
    teamId: s.team_id,
    teamName: teamNameById.get(s.team_id) ?? "-",
    monthlyCostKrw: s.monthly_cost_krw != null ? Number(s.monthly_cost_krw) : 0,
  }));
  const total = rows.reduce((sum, r) => sum + r.monthlyCostKrw, 0);

  const costByCategory = new Map<string, number>();
  for (const r of rows) {
    const key = r.category ?? "Unclassified";
    costByCategory.set(key, (costByCategory.get(key) ?? 0) + r.monthlyCostKrw);
  }
  const topCategory = [...costByCategory.entries()].sort((a, b) => b[1] - a[1])[0];
  const teamCount = new Set(rows.map((r) => r.teamId)).size;

  const projectNameById = new Map((projects ?? []).map((p) => [p.id, p.name]));
  const usageBySubscription: Record<string, SubscriptionUsageEntry[]> = {};
  for (const l of subUsageLogs ?? []) {
    if (!usageBySubscription[l.subscription_id]) usageBySubscription[l.subscription_id] = [];
    usageBySubscription[l.subscription_id].push({
      projectName: projectNameById.get(l.project_id) ?? "-",
      usedBy: l.used_by ?? "-",
      purpose: l.purpose ?? "",
      usedAt: l.used_at,
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={
          <>
            Subscriptions
            <HelpTip text="Services billed at a flat monthly rate regardless of usage, taken from corporate card records. Which project used a given subscription is recorded by its owner on the project page, and can be seen here with the View button." />
          </>
        }
        subtitle="Flat-rate subscriptions, from corporate card records"
        action={
          <Link href="/subscriptions/upload">
            <Button type="button" variant="secondary" size="sm">
              Import from a spreadsheet
            </Button>
          </Link>
        }
      />

      <FigureStrip columns={3}>
        <StatCard label="Monthly subscription total" value={formatKrw(total)} sub={<>{rows.length} subscriptions · {teamCount} divisions</>} />
        <StatCard
          label="Largest category"
          value={topCategory ? topCategory[0] : "-"}
          sub={topCategory ? formatKrw(topCategory[1]) : "No subscriptions registered."}
        />
        <StatCard
          label="Average cost per subscription"
          value={formatKrw(rows.length ? Math.round(total / rows.length) : 0)}
          sub={<>{costByCategory.size} categories</>}
        />
      </FigureStrip>

      <SubscriptionTable rows={rows} usageBySubscription={usageBySubscription} />
    </div>
  );
}
