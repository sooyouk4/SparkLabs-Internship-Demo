import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isAdminEmail, isExecEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export type SearchEntry = {
  group: "Menu" | "Division" | "Project" | "API Keys" | "Subscriptions";
  label: string;
  hint?: string;
  href: string;
};

const BASE_MENUS: { label: string; href: string; admin?: boolean; insight?: boolean }[] = [
  { label: "AI Tools Guide", href: "/guide" },
  { label: "Projects", href: "/projects" },
  { label: "API Keys", href: "/api-keys" },
  { label: "Top-up Requests", href: "/topup-requests" },
  { label: "Dashboard", href: "/", insight: true },
  { label: "Usage", href: "/usage", insight: true },
  { label: "Subscriptions", href: "/subscriptions", insight: true },
  { label: "Division Overview", href: "/admin", insight: true },
  { label: "Reports", href: "/reports", insight: true },
  { label: "Pending Approvals", href: "/admin/approvals", admin: true },
  { label: "API Key Management", href: "/admin/api-keys", admin: true },
  { label: "Stale Key Cleanup", href: "/admin/stale-keys", admin: true },
  { label: "Activity Log", href: "/admin/activity-log", admin: true },
  { label: "Settings", href: "/settings", admin: true },
];

export async function GET() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const isAdmin = isAdminEmail(email);
  const canViewInsight = isAdmin || isExecEmail(email);

  const supabase = supabaseAdmin();
  const [{ data: teams }, { data: projects }, { data: subscriptions }, { data: keys }] = await Promise.all([
    supabase.from("teams").select("id, name").order("name"),
    supabase.from("projects").select("id, name, team_id, approval_status").order("name"),
    canViewInsight
      ? supabase.from("subscriptions").select("id, name, team_id").order("name")
      : Promise.resolve({ data: [] }),
    isAdmin
      ? supabase.from("api_keys").select("id, label, service, team_id, status").neq("status", "revoked")
      : Promise.resolve({ data: [] }),
  ]);

  const teamNameById = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const entries: SearchEntry[] = [];

  for (const menu of BASE_MENUS) {
    if (menu.admin && !isAdmin) continue;
    if (menu.insight && !canViewInsight) continue;
    entries.push({ group: "Menu", label: menu.label, href: menu.href });
  }

  for (const team of teams ?? []) {
    entries.push({
      group: "Division",
      label: team.name,
      hint: canViewInsight ? "Usage" : "API Keys",
      href: canViewInsight ? `/usage/team/${team.id}` : `/api-keys/${team.id}`,
    });
  }

  for (const project of projects ?? []) {
    entries.push({
      group: "Project",
      label: project.name,
      hint: [teamNameById.get(project.team_id), project.approval_status === "pending" ? "Awaiting approval" : null]
        .filter(Boolean)
        .join(" · "),
      href: `/projects/${project.id}`,
    });
  }

  for (const key of keys ?? []) {
    entries.push({
      group: "API Keys",
      label: key.label,
      hint: [key.service, teamNameById.get(key.team_id)].filter(Boolean).join(" · "),
      href: `/admin/api-keys/${key.team_id}`,
    });
  }

  for (const sub of subscriptions ?? []) {
    entries.push({
      group: "Subscriptions",
      label: sub.name,
      hint: sub.team_id ? teamNameById.get(sub.team_id) : undefined,
      href: "/subscriptions",
    });
  }

  return NextResponse.json({ entries });
}
