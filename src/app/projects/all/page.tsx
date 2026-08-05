import { supabaseAdmin } from "@/lib/supabase";
import PageHeader from "@/components/ui/PageHeader";
import ProjectList, { type ProjectListRow } from "@/components/project-list";

export const dynamic = "force-dynamic";

export default async function AllProjectsPage() {
  const supabase = supabaseAdmin();
  const [{ data: teams }, { data: projects }] = await Promise.all([
    supabase.from("teams").select("id, name").order("name"),
    supabase
      .from("projects")
      .select("id, team_id, name, owner_name, description, estimated_savings_krw, approval_status")
      .order("created_at", { ascending: false }),
  ]);

  const teamNameById = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const rows: ProjectListRow[] = (projects ?? []).map((p) => ({
    id: p.id,
    teamName: teamNameById.get(p.team_id) ?? "-",
    name: p.name,
    ownerName: p.owner_name,
    description: p.description,
    estimatedSavingsKrw: p.estimated_savings_krw != null ? Number(p.estimated_savings_krw) : null,
    approvalStatus: (p.approval_status ?? "pending") as ProjectListRow["approvalStatus"],
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="All projects" subtitle={<>{rows.length} projects registered across all divisions.</>} />
      <ProjectList projects={rows} />
    </div>
  );
}
