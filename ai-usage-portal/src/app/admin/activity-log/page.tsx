import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import PageHeader from "@/components/ui/PageHeader";
import Badge from "@/components/ui/Badge";

export const dynamic = "force-dynamic";

const LIMIT = 300;

type ActivityRow = {
  type:
    | "Sign in"
    | "Register project"
    | "Project approved or rejected"
    | "Project renamed"
    | "Key copied"
    | "Emergency issue used"
    | "Emergency issue reviewed"
    | "Top-up request";
  actor: string;
  detail: string;
  at: string;
};

const TYPE_TONE: Record<ActivityRow["type"], "neutral" | "accent" | "danger" | "warning" | "success"> = {
  "Sign in": "neutral",
  "Register project": "success",
  "Project approved or rejected": "accent",
  "Project renamed": "warning",
  "Key copied": "neutral",
  "Emergency issue used": "danger",
  "Emergency issue reviewed": "success",
  "Top-up request": "warning",
};

export default async function ActivityLogPage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/");
  }

  const supabase = supabaseAdmin();

  const [loginLogRes, projectsRes, nameChangesRes, keyCopyLogRes, emergencyKeysRes, confirmedEmergencyRes, topupRes, teamsRes] = await Promise.all([
    supabase.from("login_log").select("email, logged_in_at").order("logged_in_at", { ascending: false }).limit(LIMIT),
    supabase
      .from("projects")
      .select("name, created_by, created_at, team_id, approval_status, approved_by, approved_at")
      .order("created_at", { ascending: false })
      .limit(LIMIT),
    supabase
      .from("project_name_changes")
      .select("old_name, new_name, reason, changed_by, changed_at")
      .order("changed_at", { ascending: false })
      .limit(LIMIT),
    supabase
      .from("key_copy_log")
      .select("copied_by, purpose, copied_at, api_keys:api_key_id(service, label), projects:project_id(name)")
      .order("copied_at", { ascending: false })
      .limit(LIMIT),
    supabase
      .from("api_keys")
      .select("service, label, created_by, emergency_reason, emergency_requested_at")
      .eq("is_emergency", true)
      .not("emergency_requested_at", "is", null)
      .order("emergency_requested_at", { ascending: false })
      .limit(LIMIT),
    supabase
      .from("api_keys")
      .select("service, label, emergency_confirmed_by, emergency_confirmed_at")
      .eq("emergency_confirmed", true)
      .not("emergency_confirmed_at", "is", null)
      .order("emergency_confirmed_at", { ascending: false })
      .limit(LIMIT),
    supabase
      .from("topup_requests")
      .select("requester_name, reason, requested_amount, requested_at, status, team_id")
      .order("requested_at", { ascending: false })
      .limit(LIMIT),
    supabase.from("teams").select("id, name"),
  ]);

  const teamNameById = new Map((teamsRes.data ?? []).map((t) => [t.id, t.name]));

  const rows: ActivityRow[] = [
    ...(loginLogRes.data ?? []).map((r) => ({
      type: "Sign in" as const,
      actor: r.email,
      detail: "Sign in",
      at: r.logged_in_at,
    })),
    ...(projectsRes.data ?? []).map((r) => ({
      type: "Register project" as const,
      actor: r.created_by ?? "-",
      detail: `${teamNameById.get(r.team_id) ?? "-"} · ${r.name} · status: ${r.approval_status}`,
      at: r.created_at,
    })),
    ...(projectsRes.data ?? [])
      .filter((r) => r.approval_status !== "pending" && r.approved_at)
      .map((r) => ({
        type: "Project approved or rejected" as const,
        actor: r.approved_by ?? "-",
        detail: `${teamNameById.get(r.team_id) ?? "-"} · ${r.name} · ${r.approval_status === "approved" ? "Approve" : "Reject"}`,
        at: r.approved_at as string,
      })),
    ...(nameChangesRes.data ?? []).map((r) => ({
      type: "Project renamed" as const,
      actor: r.changed_by ?? "-",
      detail: `"${r.old_name}" → "${r.new_name}" · reason: ${r.reason}`,
      at: r.changed_at,
    })),
    ...(keyCopyLogRes.data ?? []).map((r) => {
      const key = r.api_keys as unknown as { service: string; label: string } | null;
      const project = r.projects as unknown as { name: string } | null;
      const isEmergencyUse = (r.purpose ?? "").startsWith("[Emergency]");
      const type: "Emergency issue used" | "Key copied" = isEmergencyUse ? "Emergency issue used" : "Key copied";
      return {
        type,
        actor: r.copied_by ?? "-",
        detail: `${key?.service ?? "-"} · ${key?.label ?? "-"}${project ? ` · project: ${project.name}` : ""} · ${r.purpose ?? "-"}`,
        at: r.copied_at,
      };
    }),
    ...(emergencyKeysRes.data ?? []).map((r) => ({
      type: "Emergency issue used" as const,
      actor: r.created_by ?? "-",
      detail: `${r.service} · ${r.label} · ${r.emergency_reason ?? "-"}`,
      at: r.emergency_requested_at as string,
    })),
    ...(confirmedEmergencyRes.data ?? []).map((r) => ({
      type: "Emergency issue reviewed" as const,
      actor: r.emergency_confirmed_by ?? "-",
      detail: `${r.service} · ${r.label} · reviewed`,
      at: r.emergency_confirmed_at as string,
    })),
    ...(topupRes.data ?? []).map((r) => ({
      type: "Top-up request" as const,
      actor: r.requester_name,
      detail: `${teamNameById.get(r.team_id) ?? "-"} · ${r.requested_amount != null ? `$${Number(r.requested_amount).toLocaleString("en-US")}` : "-"} · ${r.reason} · ${r.status}`,
      at: r.requested_at,
    })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Activity log"
        subtitle="Sign-ins, project registrations, approvals and renames, key copies, emergency issues and their reviews, and top-up requests, gathered in time order. Up to 300 of each."
      />

      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--surface-muted)] text-left text-black/45 dark:text-white/45">
                <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Time</th>
                <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Type</th>
                <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Who</th>
                <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Detail</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-muted)] transition-colors">
                  <td className="px-4 py-3 whitespace-nowrap text-[var(--text-muted)]">
                    {new Date(r.at).toLocaleString("en-US")}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <Badge tone={TYPE_TONE[r.type]}>{r.type}</Badge>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap font-medium">{r.actor}</td>
                  <td className="px-4 py-3 text-[var(--text-strong)]">{r.detail}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-[var(--text-faint)]">
                    No activity recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
