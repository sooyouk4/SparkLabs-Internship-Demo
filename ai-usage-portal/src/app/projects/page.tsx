import { supabaseAdmin } from "@/lib/supabase";
import { getAdminNotifyEmails } from "@/lib/admins";
import HelpTip from "@/components/help-tip";
import ProjectForm from "@/components/project-form";
import PageHeader from "@/components/ui/PageHeader";

export const dynamic = "force-dynamic";

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ teamId?: string }>;
}) {
  const { teamId } = await searchParams;
  const supabase = supabaseAdmin();
  const { data: teams } = await supabase.from("teams").select("id, name").order("name");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={
          <>
            Register a new project
            <HelpTip text="Register the projects your division has under way. Top-up requests and API key usage records attach to them. Registered projects appear under your division in the sidebar." />
          </>
        }
        subtitle="Once an administrator approves it, the project appears under its division in the sidebar."
      />
      <p className="text-xs text-[var(--text-faint)] -mt-2">
        If approval is taking a while, or you have any questions, contact Business Support (
        {getAdminNotifyEmails().join(", ")}).
      </p>
      <ProjectForm teams={teams ?? []} defaultTeamId={teamId} />
    </div>
  );
}
