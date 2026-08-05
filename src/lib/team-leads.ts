import { supabaseAdmin } from "@/lib/supabase";

export async function getTeamLeadTeamIds(email?: string | null): Promise<string[]> {
  if (!email) return [];
  const supabase = supabaseAdmin();
  const { data } = await supabase.from("team_leads").select("team_id").eq("email", email.toLowerCase());
  return (data ?? []).map((r) => r.team_id);
}

export async function isTeamLeadOfTeam(email: string | null | undefined, teamId: string): Promise<boolean> {
  const teamIds = await getTeamLeadTeamIds(email);
  return teamIds.includes(teamId);
}
