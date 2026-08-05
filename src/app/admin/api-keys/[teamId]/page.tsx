import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { getTeamKeysData } from "@/lib/team-keys-data";
import ProxyKeyTable from "@/components/proxy-key-table";
import ApiKeyTabs from "@/components/api-key-tabs";
import DirectKeyPanel from "@/components/direct-key-panel";
import IssueKeyForm from "@/components/issue-key-form";

export const dynamic = "force-dynamic";

export default async function AdminTeamApiKeysPage({ params }: { params: Promise<{ teamId: string }> }) {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/guide");
  }

  const { teamId } = await params;
  const { team, rows, directRows, projectsByTeam, projects, anthropicAutoCreateCandidates, openaiAutoCreateCandidates } =
    await getTeamKeysData(teamId);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-semibold">{team.name}</h2>
        <p className="text-sm text-[var(--text-muted)] mt-1">
          Revoking OpenRouter keys, creating Anthropic workspaces and OpenAI projects, and registering or
          revoking directly issued keys all happen here. Everyone else uses the &quot;API Keys&quot; menu,
          where they can only view and copy.
        </p>
      </div>

      <ApiKeyTabs
        openRouterPanel={
          <div className="flex flex-col gap-4">
            <IssueKeyForm
              teams={[{ id: teamId, name: team.name }]}
              projects={projects.map((p) => ({ id: p.id, name: p.name, team_id: teamId }))}
            />
            <ProxyKeyTable
              rows={rows}
              isAdmin
              projectsByTeam={projectsByTeam}
              showTeamColumn={false}
              showSearch
            />
          </div>
        }
        anthropicPanel={
          <DirectKeyPanel
            teamId={teamId}
            teamName={team.name}
            isAdmin
            rows={directRows}
            service="Anthropic"
            projects={projects}
            autoCreateCandidates={anthropicAutoCreateCandidates}
          />
        }
        openaiPanel={
          <DirectKeyPanel
            teamId={teamId}
            teamName={team.name}
            isAdmin
            rows={directRows}
            service="OpenAI"
            projects={projects}
            autoCreateCandidates={openaiAutoCreateCandidates}
          />
        }
        geminiPanel={
          <DirectKeyPanel
            teamId={teamId}
            teamName={team.name}
            isAdmin
            rows={directRows}
            service="Gemini"
            projects={projects}
            autoCreateCandidates={[]}
          />
        }
        resendPanel={
          <DirectKeyPanel
            teamId={teamId}
            teamName={team.name}
            isAdmin
            rows={directRows}
            service="Resend"
            projects={projects}
            autoCreateCandidates={[]}
          />
        }
      />
    </div>
  );
}
