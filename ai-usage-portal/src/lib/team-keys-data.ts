import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase";
import type { ProxyKeyRow } from "@/components/proxy-key-table";
import type { DirectKeyRow } from "@/components/direct-key-panel";
import type { ProjectOption } from "@/components/copy-key-modal";

export async function getTeamKeysData(teamId: string) {
  const supabase = supabaseAdmin();
  const { data: team } = await supabase.from("teams").select("id, name").eq("id", teamId).single();
  if (!team) notFound();

  const [{ data: keys }, { data: directKeys }, { data: projects }] = await Promise.all([
    supabase
      .from("api_keys")
      .select("id, team_id, project_id, masked_key, full_key, limit_usd, status, created_by, created_on")
      .eq("team_id", teamId)
      .eq("service", "OpenRouter")
      .order("created_on", { ascending: false }),
    supabase
      .from("api_keys")
      .select(
        "id, service, label, masked_key, full_key, provider_hash, project_id, status, is_emergency, created_by, created_on"
      )
      .eq("team_id", teamId)
      .in("service", ["Anthropic", "OpenAI", "Resend", "Gemini"])
      .order("created_on", { ascending: false }),
    supabase
      .from("projects")
      .select("id, name, team_id, approval_status, wants_anthropic, wants_openai")
      .eq("team_id", teamId)
      .order("name"),
  ]);


  const projectById = new Map((projects ?? []).map((p) => [p.id, p.name]));
  const rows: ProxyKeyRow[] = (keys ?? []).map((k) => ({
    id: k.id,
    teamId: k.team_id,
    teamName: team.name,
    projectId: k.project_id,
    projectName: k.project_id ? projectById.get(k.project_id) ?? null : null,
    maskedKey: k.masked_key,
    fullKey: k.status === "active" ? k.full_key : null,
    limitUsd: k.limit_usd != null ? Number(k.limit_usd) : null,
    status: k.status as "active" | "revoked",
    createdBy: k.created_by ?? "-",
    createdOn: k.created_on ?? "-",
  }));

  const directRows: DirectKeyRow[] = (directKeys ?? []).map((k) => ({
    id: k.id,
    service: k.service as "Anthropic" | "OpenAI" | "Resend" | "Gemini",
    label: k.label,
    maskedKey: k.masked_key,
    fullKey: k.status === "active" ? k.full_key : null,
    externalId: k.provider_hash,
    projectId: k.project_id,
    projectName: k.project_id ? projectById.get(k.project_id) ?? null : null,
    status: k.status as DirectKeyRow["status"],
    isEmergency: k.is_emergency ?? false,
    createdBy: k.created_by ?? "-",
    createdOn: k.created_on ?? "-",
  }));

  const emergencyKeyServices = Array.from(
    new Set(
      (directKeys ?? [])
        .filter(
          (k) => k.is_emergency && k.status === "active" && !k.project_id && (k.service === "OpenAI" || k.service === "Gemini")
        )
        .map((k) => k.service as "Anthropic" | "OpenAI" | "Gemini")
    )
  );

  const projectsByTeam: Record<string, ProjectOption[]> = {
    [teamId]: (projects ?? []).map((p) => ({ id: p.id, name: p.name })),
  };

  const approvedProjects = (projects ?? []).filter((p) => p.approval_status === "approved");
  const anthropicAutoCreateCandidates: ProjectOption[] = approvedProjects
    .filter((p) => p.wants_anthropic)
    .map((p) => ({ id: p.id, name: p.name }));
  const openaiAutoCreateCandidates: ProjectOption[] = approvedProjects
    .filter((p) => p.wants_openai)
    .map((p) => ({ id: p.id, name: p.name }));

  return {
    team,
    rows,
    directRows,
    projectsByTeam,
    projects: (projects ?? []).map((p) => ({ id: p.id, name: p.name })),
    anthropicAutoCreateCandidates,
    openaiAutoCreateCandidates,
    emergencyKeyServices,
  };
}
