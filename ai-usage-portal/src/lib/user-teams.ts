import { supabaseAdmin } from "@/lib/supabase";
import { getTeamLeadTeamIds } from "@/lib/team-leads";

export async function getUserTeamIds(email?: string | null): Promise<string[]> {
  if (!email) return [];
  const normalized = email.toLowerCase();

  const supabase = supabaseAdmin();
  const [{ data: projects }, leadTeamIds] = await Promise.all([
    supabase
      .from("projects")
      .select("team_id")
      .or(`created_by.ilike."${normalized}",owner_email.ilike."${normalized}"`),
    getTeamLeadTeamIds(email),
  ]);

  const ids = new Set<string>(leadTeamIds);
  for (const p of projects ?? []) {
    if (p.team_id) ids.add(p.team_id);
  }
  return [...ids];
}
