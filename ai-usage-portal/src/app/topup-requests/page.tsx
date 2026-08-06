import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import TopupRequestForm from "@/components/topup-request-form";
import TopupRequestList, { type TopupRow } from "@/components/topup-request-list";
import PageHeader from "@/components/ui/PageHeader";

export const dynamic = "force-dynamic";

export default async function TopupRequestsPage() {
  const session = await auth();
  const admin = isAdminEmail(session?.user?.email);

  const supabase = supabaseAdmin();
  const [{ data: teams }, { data: projects }, { data: requests }] = await Promise.all([
    supabase.from("teams").select("id, name").order("name"),
    supabase.from("projects").select("id, name, team_id").order("name"),
    supabase
      .from("topup_requests")
      .select("id, requester_name, team_id, project_id, reason, requested_amount, requested_at, status")
      .order("requested_at", { ascending: false }),
  ]);

  const teamNameById = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const projectById = new Map((projects ?? []).map((p) => [p.id, p.name]));

  const rows: TopupRow[] = (requests ?? []).map((r) => ({
    id: r.id,
    requesterName: r.requester_name,
    teamName: teamNameById.get(r.team_id) ?? "-",
    reason: r.reason,
    projectName: r.project_id ? projectById.get(r.project_id) ?? "-" : null,
    requestedAmount: r.requested_amount != null ? Number(r.requested_amount) : null,
    requestedAt: r.requested_at,
    status: r.status as TopupRow["status"],
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Top-up request"
        subtitle="If you need more tokens or credit, leave your name and the reason. The related project has to be registered before you can request."
      />

      <TopupRequestForm teams={teams ?? []} projects={projects ?? []} />
      <TopupRequestList rows={rows} isAdmin={admin} />
    </div>
  );
}
