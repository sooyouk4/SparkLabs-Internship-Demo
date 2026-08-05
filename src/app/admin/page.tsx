import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { canViewInsights } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { computeAllProjectModelUsage } from "@/lib/project-model-usage";
import AdminTeamTable, { type AdminTeamRow } from "@/components/admin-team-table";
import ProjectModelBars, { type ProjectBarRow } from "@/components/project-model-bars";
import HelpTip from "@/components/help-tip";
import PageHeader from "@/components/ui/PageHeader";
import Card from "@/components/ui/Card";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const session = await auth();
  if (!canViewInsights(session?.user?.email)) {
    redirect("/");
  }

  const supabase = supabaseAdmin();

  const [{ data: teams }, { data: payments }, { data: agents }, { data: projects }] = await Promise.all([
    supabase.from("teams").select("id, name, blocked, reason_requested_at").order("name"),
    supabase.from("payments").select("team_id, amount_krw, billed_month"),
    supabase.from("agents").select("team_id"),
    supabase.from("projects").select("team_id, estimated_savings_krw"),
  ]);

  const rows: AdminTeamRow[] = (teams ?? []).map((t) => {
    const teamPayments = (payments ?? []).filter((p) => p.team_id === t.id);
    const totalKrw = teamPayments.reduce((sum, p) => sum + Number(p.amount_krw), 0);
    const lastActivity = teamPayments
      .map((p) => p.billed_month)
      .sort()
      .at(-1);
    const agentCount = (agents ?? []).filter((a) => a.team_id === t.id).length;
    const teamProjects = (projects ?? []).filter((p) => p.team_id === t.id);
    const projectCount = teamProjects.length;
    const estimatedSavingsKrw = teamProjects.reduce(
      (sum, p) => sum + Number(p.estimated_savings_krw ?? 0),
      0
    );

    return {
      id: t.id,
      name: t.name,
      totalKrw,
      agentCount,
      projectCount,
      estimatedSavingsKrw,
      lastActivity: lastActivity ?? "-",
      blocked: t.blocked,
      reasonRequestedAt: t.reason_requested_at,
    };
  });

  const projectModelUsage = await computeAllProjectModelUsage();
  const barRows: ProjectBarRow[] = projectModelUsage
    .filter((p) => p.modelEstimate.length > 0)
    .map((p) => ({
      projectId: p.projectId,
      projectName: p.projectName,
      teamName: p.teamName,
      isMeasured: p.allocationBasis === "measured",
      models: p.modelEstimate
        .map((m) => ({ model: m.model, usageUsd: m.usageUsd }))
        .sort((a, b) => b.usageUsd - a.usageUsd),
    }))
    .sort((a, b) => b.models.reduce((s, m) => s + m.usageUsd, 0) - a.models.reduce((s, m) => s + m.usageUsd, 0));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Division overview"
        subtitle="Review usage per division and, where necessary, block access or ask for an explanation."
      />

      <AdminTeamTable teams={rows} />

      <Card>
        <h2 className="text-sm font-medium mb-4">
          Model usage by project (last 30 days)
          <HelpTip text="Projects with their own key show measured figures. Projects sharing a division-wide key are marked (estimated) and apportioned by how often each copied the key. The coloured segments within each bar are the spend share per model." />
        </h2>
        <ProjectModelBars rows={barRows} />
      </Card>
    </div>
  );
}
