import { supabaseAdmin } from "@/lib/supabase";
import { fetchKeyActivity, type ModelActivity } from "@/lib/openrouter";

export type ProjectModelUsage = {
  projectId: string;
  projectName: string;
  teamId: string;
  teamName: string;
  modelEstimate: { model: string; provider: string; usageUsd: number; requests: number }[];
  allocationBasis: "measured" | "copy_count" | "even_split" | "full";
};

export async function computeAllProjectModelUsage(): Promise<ProjectModelUsage[]> {
  const supabase = supabaseAdmin();
  const [{ data: teams }, { data: projects }, { data: copyLogs }, { data: proxyKeys }] = await Promise.all([
    supabase.from("teams").select("id, name"),
    supabase.from("projects").select("id, team_id, name"),
    supabase.from("key_copy_log").select("project_id"),
    supabase
      .from("api_keys")
      .select("team_id, project_id, provider_hash")
      .eq("service", "OpenRouter")
      .eq("status", "active"),
  ]);

  const teamNameById = new Map((teams ?? []).map((t) => [t.id, t.name]));

  const activityByProjectKey = new Map<string, ModelActivity[]>();
  const activityByTeam = new Map<string, ModelActivity[]>();

  for (const key of proxyKeys ?? []) {
    if (!key.provider_hash) continue;
    try {
      const activity = await fetchKeyActivity(key.provider_hash);
      if (key.project_id) {
        activityByProjectKey.set(key.project_id, [...(activityByProjectKey.get(key.project_id) ?? []), ...activity]);
      } else {
        activityByTeam.set(key.team_id, [...(activityByTeam.get(key.team_id) ?? []), ...activity]);
      }
    } catch {
    }
  }

  const copyCountByProject = new Map<string, number>();
  for (const log of copyLogs ?? []) {
    copyCountByProject.set(log.project_id, (copyCountByProject.get(log.project_id) ?? 0) + 1);
  }

  const projectsNeedingEstimate = new Map<string, string[]>();
  for (const p of projects ?? []) {
    if (activityByProjectKey.has(p.id)) continue;
    const list = projectsNeedingEstimate.get(p.team_id) ?? [];
    list.push(p.id);
    projectsNeedingEstimate.set(p.team_id, list);
  }

  return (projects ?? []).map((p) => {
    const ownActivity = activityByProjectKey.get(p.id);
    let modelEstimate: ProjectModelUsage["modelEstimate"];
    let allocationBasis: ProjectModelUsage["allocationBasis"];

    if (ownActivity) {
      modelEstimate = ownActivity
        .filter((a) => a.usage > 0 || a.requests > 0)
        .map((a) => ({ model: a.model, provider: a.provider, usageUsd: a.usage, requests: a.requests }));
      allocationBasis = "measured";
    } else {
      const teamActivity = activityByTeam.get(p.team_id) ?? [];
      const teamProjectIds = projectsNeedingEstimate.get(p.team_id) ?? [];
      const totalWeight = teamProjectIds.reduce((sum, id) => sum + (copyCountByProject.get(id) ?? 0), 0);
      const projectWeight = copyCountByProject.get(p.id) ?? 0;
      const share = totalWeight > 0 ? projectWeight / totalWeight : 1 / (teamProjectIds.length || 1);

      modelEstimate = teamActivity
        .filter((a) => a.usage > 0 || a.requests > 0)
        .map((a) => ({
          model: a.model,
          provider: a.provider,
          usageUsd: a.usage * share,
          requests: Math.round(a.requests * share),
        }))
        .filter((a) => a.usageUsd > 0 || a.requests > 0);
      allocationBasis = totalWeight > 0 ? "copy_count" : teamProjectIds.length > 1 ? "even_split" : "full";
    }

    return {
      projectId: p.id,
      projectName: p.name,
      teamId: p.team_id,
      teamName: teamNameById.get(p.team_id) ?? "-",
      modelEstimate,
      allocationBasis,
    };
  });
}
