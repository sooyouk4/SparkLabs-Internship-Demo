import { supabaseAdmin } from "@/lib/supabase";

export type TeamAdoption = {
  teamId: string;
  teamName: string;
  activeUsers: number;
  copyCount: number;
  lastActivityAt: string | null;
};

export type MemberBasedAdoption = {
  month: string;
  seatCount: number;
  activeCount: number;
  idleCount: number;
  idleNames: string[];
};

export type AdoptionSummary = {
  memberBased: MemberBasedAdoption | null;
  activeUserCount: number;
  loggedInUserCount: number;
  teams: TeamAdoption[];
  idleTeams: TeamAdoption[];
  windowDays: number;
};

export async function getAdoptionSummary(windowDays = 30): Promise<AdoptionSummary> {
  const since = new Date(Date.now() - windowDays * 86400000).toISOString();
  const supabase = supabaseAdmin();

  const [{ data: teams }, { data: projects }, { data: copyLogs }, { data: logins }, { data: memberSettings }] =
    await Promise.all([
      supabase.from("teams").select("id, name").order("name"),
      supabase.from("projects").select("id, team_id"),
      supabase.from("key_copy_log").select("project_id, copied_by, copied_at").gte("copied_at", since),
      supabase.from("login_log").select("email").gte("logged_in_at", since),
      supabase
        .from("portal_settings")
        .select("key, value")
        .like("key", "member_analytics:%")
        .order("key", { ascending: false })
        .limit(1),
    ]);

  let memberBased: MemberBasedAdoption | null = null;
  if (memberSettings?.[0]?.value) {
    try {
      const m = JSON.parse(memberSettings[0].value) as {
        month: string;
        seatCount: number;
        activeCount: number;
        idleCount: number;
        members: { name: string; email: string; daysActive: number }[];
      };
      memberBased = {
        month: m.month,
        seatCount: m.seatCount,
        activeCount: m.activeCount,
        idleCount: m.idleCount,
        idleNames: (m.members ?? []).filter((x) => x.daysActive === 0).map((x) => x.name || x.email),
      };
    } catch {
    }
  }

  const teamIdByProject = new Map((projects ?? []).map((p) => [p.id, p.team_id]));

  const byTeam = new Map<string, { users: Set<string>; count: number; last: string | null }>();
  for (const log of copyLogs ?? []) {
    const teamId = log.project_id ? teamIdByProject.get(log.project_id) : null;
    if (!teamId) continue;
    const entry = byTeam.get(teamId) ?? { users: new Set<string>(), count: 0, last: null };
    if (log.copied_by) entry.users.add(log.copied_by.toLowerCase());
    entry.count += 1;
    if (!entry.last || log.copied_at > entry.last) entry.last = log.copied_at;
    byTeam.set(teamId, entry);
  }

  const teamRows: TeamAdoption[] = (teams ?? []).map((t) => {
    const entry = byTeam.get(t.id);
    return {
      teamId: t.id,
      teamName: t.name,
      activeUsers: entry?.users.size ?? 0,
      copyCount: entry?.count ?? 0,
      lastActivityAt: entry?.last ?? null,
    };
  });

  const allUsers = new Set<string>();
  for (const log of copyLogs ?? []) {
    if (log.copied_by) allUsers.add(log.copied_by.toLowerCase());
  }
  const loginUsers = new Set<string>();
  for (const l of logins ?? []) {
    if (l.email) loginUsers.add(l.email.toLowerCase());
  }

  return {
    memberBased,
    activeUserCount: allUsers.size,
    loggedInUserCount: loginUsers.size,
    teams: [...teamRows].sort((a, b) => b.copyCount - a.copyCount || a.teamName.localeCompare(b.teamName, "ko")),
    idleTeams: teamRows.filter((t) => t.copyCount === 0),
    windowDays,
  };
}
