import { supabaseAdmin } from "@/lib/supabase";
import { getTeamTokenTotals, type TeamTokenTotal } from "@/lib/team-usage";
import { getReferenceRate, type MaybeFxRate } from "@/lib/fx";

export type TeamSpend = {
  teamId: string;
  teamName: string;
  usageUsd: number;
  subscriptionKrw: number;
  combinedKrw: number | null;
};

export type TeamSpendSummary = {
  teams: TeamSpend[];
  fx: MaybeFxRate;
};

export async function getTeamSpend(prefetchedTotals?: TeamTokenTotal[]): Promise<TeamSpendSummary> {
  const supabase = supabaseAdmin();

  const [{ data: teams }, { data: subs }, tokenTotals, fx] = await Promise.all([
    supabase.from("teams").select("id, name").order("name"),
    supabase.from("subscriptions").select("team_id, monthly_cost_krw"),
    prefetchedTotals ? Promise.resolve(prefetchedTotals) : getTeamTokenTotals(),
    getReferenceRate(),
  ]);

  const usageByTeam = new Map<string, number>();
  for (const t of tokenTotals) usageByTeam.set(t.id, (usageByTeam.get(t.id) ?? 0) + t.usageUsd);

  const subsByTeam = new Map<string, number>();
  for (const s of subs ?? []) {
    if (!s.team_id) continue;
    subsByTeam.set(s.team_id, (subsByTeam.get(s.team_id) ?? 0) + Number(s.monthly_cost_krw ?? 0));
  }

  const rows: TeamSpend[] = (teams ?? []).map((team) => {
    const usageUsd = usageByTeam.get(team.id) ?? 0;
    const subscriptionKrw = subsByTeam.get(team.id) ?? 0;
    return {
      teamId: team.id,
      teamName: team.name,
      usageUsd,
      subscriptionKrw,
      combinedKrw: fx ? subscriptionKrw + usageUsd * fx.rate : null,
    };
  });

  rows.sort((a, b) => (b.combinedKrw ?? b.usageUsd) - (a.combinedKrw ?? a.usageUsd));

  return { teams: rows.filter((r) => r.usageUsd > 0 || r.subscriptionKrw > 0), fx };
}
