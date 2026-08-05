import { supabaseAdmin } from "@/lib/supabase";
import { fetchKeyActivity } from "@/lib/openrouter";
import { fetchAnthropicCostByWorkspaceAndModelMulti } from "@/lib/anthropic";
import { getAllAnthropicAdminCostKeys } from "@/lib/provider-accounts";
import { fetchOpenAICostByProjectAndModel } from "@/lib/openai";
import { getAdminCostKey } from "@/lib/provider-accounts";

export type TeamTokenTotal = { id: string; name: string; usageUsd: number; requests: number };

export async function getTeamTokenTotals(): Promise<TeamTokenTotal[]> {
  const supabase = supabaseAdmin();
  const [{ data: teams }, { data: proxyKeys }, { data: anthropicKeys }, { data: openaiKeys }] = await Promise.all([
    supabase.from("teams").select("id, name").order("name"),
    supabase.from("api_keys").select("team_id, provider_hash").eq("service", "OpenRouter").eq("status", "active"),
    supabase
      .from("api_keys")
      .select("team_id, provider_hash")
      .eq("service", "Anthropic")
      .neq("status", "revoked")
      .not("provider_hash", "is", null),
    supabase
      .from("api_keys")
      .select("team_id, provider_hash")
      .eq("service", "OpenAI")
      .neq("status", "revoked")
      .not("provider_hash", "is", null),
  ]);

  const teamTotals = new Map<string, { usage: number; requests: number }>();
  function addToTeam(teamId: string, usage: number, requests: number) {
    const existing = teamTotals.get(teamId) ?? { usage: 0, requests: 0 };
    teamTotals.set(teamId, { usage: existing.usage + usage, requests: existing.requests + requests });
  }

  await Promise.all(
    (proxyKeys ?? []).map(async (key) => {
      if (!key.provider_hash) return;
      try {
        const activity = await fetchKeyActivity(key.provider_hash);
        for (const a of activity) addToTeam(key.team_id, a.usage, a.requests);
      } catch {
      }
    })
  );

  const workspaceTeamId = new Map((anthropicKeys ?? []).map((k) => [k.provider_hash as string, k.team_id]));
  const anthropicAdminKeys = await getAllAnthropicAdminCostKeys();
  if (anthropicAdminKeys.length > 0 && workspaceTeamId.size > 0) {
    try {
      const anthropicModelCosts = await fetchAnthropicCostByWorkspaceAndModelMulti(anthropicAdminKeys);
      for (const r of anthropicModelCosts) {
        if (r.costUsd <= 0) continue;
        const teamId = workspaceTeamId.get(r.workspaceId);
        if (!teamId) continue;
        addToTeam(teamId, r.costUsd, 0);
      }
    } catch {
    }
  }

  const openaiProjectTeamId = new Map((openaiKeys ?? []).map((k) => [k.provider_hash as string, k.team_id]));
  const openaiAdminKey = await getAdminCostKey("openai");
  if (openaiAdminKey && openaiProjectTeamId.size > 0) {
    try {
      const openaiModelCosts = await fetchOpenAICostByProjectAndModel(openaiAdminKey);
      for (const r of openaiModelCosts) {
        if (r.costUsd <= 0) continue;
        const teamId = openaiProjectTeamId.get(r.projectId);
        if (!teamId) continue;
        addToTeam(teamId, r.costUsd, 0);
      }
    } catch {
    }
  }

  return (teams ?? [])
    .map((t) => {
      const totals = teamTotals.get(t.id) ?? { usage: 0, requests: 0 };
      return { id: t.id, name: t.name, usageUsd: totals.usage, requests: totals.requests };
    })
    .sort((a, b) => b.usageUsd - a.usageUsd || b.requests - a.requests);
}
