import { notFound } from "next/navigation";
import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase";
import PageHeader from "@/components/ui/PageHeader";
import Button from "@/components/ui/Button";
import ProjectList, { type ProjectListRow } from "@/components/project-list";

export const dynamic = "force-dynamic";

export default async function TeamProjectsPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const supabase = supabaseAdmin();

  const [{ data: team }, { data: projects }] = await Promise.all([
    supabase.from("teams").select("id, name").eq("id", teamId).single(),
    supabase
      .from("projects")
      .select("id, team_id, name, owner_name, description, estimated_savings_krw, approval_status")
      .eq("team_id", teamId)
      .order("created_at", { ascending: false }),
  ]);

  if (!team) notFound();

  const rows: ProjectListRow[] = (projects ?? []).map((p) => ({
    id: p.id,
    teamName: team.name,
    name: p.name,
    ownerName: p.owner_name,
    description: p.description,
    estimatedSavingsKrw: p.estimated_savings_krw != null ? Number(p.estimated_savings_krw) : null,
    approvalStatus: (p.approval_status ?? "pending") as ProjectListRow["approvalStatus"],
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={<>{team.name} — projects</>}
        subtitle={<>{rows.length} projects registered in this division.</>}
        action={
          <Link href={`/projects?teamId=${teamId}`}>
            <Button variant="primary" size="sm">
              + Register a new project
            </Button>
          </Link>
        }
      />
      <ProjectList projects={rows} showTeamColumn={false} />
    </div>
  );
}
