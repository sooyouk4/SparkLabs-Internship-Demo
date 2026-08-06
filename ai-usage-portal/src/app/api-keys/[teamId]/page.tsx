import { getTeamKeysData } from "@/lib/team-keys-data";
import ProxyKeyTable from "@/components/proxy-key-table";
import EmergencyKeyForm from "@/components/emergency-key-form";
import ApiKeyTabs from "@/components/api-key-tabs";
import DirectKeyPanel from "@/components/direct-key-panel";

export const dynamic = "force-dynamic";

export default async function ApiKeysTeamPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const {
    team,
    rows,
    directRows,
    projectsByTeam,
    projects,
    anthropicAutoCreateCandidates,
    openaiAutoCreateCandidates,
    emergencyKeyServices,
  } = await getTeamKeysData(teamId);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-semibold">{team.name}</h2>
        <p className="text-sm text-[var(--text-muted)] mt-1">
          Proxy keys for this division, by project. Keys are issued as part of Business Support approving the
          project, and the owner is emailed once that happens. If you cannot wait, anyone can use the
          emergency issue option below. Anyone may copy a key, but each copy has to record a purpose.
        </p>
      </div>

      <EmergencyKeyForm
        teamId={teamId}
        teamName={team.name}
        projects={projects}
        directServices={emergencyKeyServices}
      />

      <ApiKeyTabs
        openRouterPanel={
          <ProxyKeyTable
            rows={rows}
            isAdmin={false}
            projectsByTeam={projectsByTeam}
            showTeamColumn={false}
            showSearch
          />
        }
        anthropicPanel={
          <DirectKeyPanel
            teamId={teamId}
            teamName={team.name}
            isAdmin={false}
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
            isAdmin={false}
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
            isAdmin={false}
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
            isAdmin={false}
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
