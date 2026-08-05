import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import HelpTip from "@/components/help-tip";
import Badge from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import UnregisteredScopeList, { type UnregisteredScope } from "@/components/unregistered-scope-list";
import { listAnthropicWorkspaces } from "@/lib/anthropic";
import { listOpenAIProjects } from "@/lib/openai";
import { getAdminCostKey } from "@/lib/provider-accounts";

export const dynamic = "force-dynamic";

export default async function AdminApiKeysPage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/");
  }

  const supabase = supabaseAdmin();
  const [{ data: teams }, { data: keys }, { data: projects }] = await Promise.all([
    supabase.from("teams").select("id, name").order("name"),
    supabase.from("api_keys").select("team_id, status, is_emergency, emergency_confirmed, service, provider_hash"),
    supabase.from("projects").select("id, name, team_id").eq("approval_status", "approved").order("name"),
  ]);

  const registered = new Set(
    (keys ?? []).filter((k) => k.status !== "revoked" && k.provider_hash).map((k) => `${k.service}:${k.provider_hash}`)
  );
  const unregistered: UnregisteredScope[] = [];
  const [anthropicKey, openaiKey] = await Promise.all([
    getAdminCostKey("anthropic"),
    getAdminCostKey("openai"),
  ]);
  const [anthropicWorkspaces, openaiProjects] = await Promise.all([
    anthropicKey ? listAnthropicWorkspaces(anthropicKey).catch(() => []) : Promise.resolve([]),
    openaiKey ? listOpenAIProjects(openaiKey).catch(() => []) : Promise.resolve([]),
  ]);
  for (const w of anthropicWorkspaces) {
    if (w.archived || registered.has(`Anthropic:${w.id}`)) continue;
    unregistered.push({ service: "Anthropic", externalId: w.id, name: w.name });
  }
  for (const pr of openaiProjects) {
    if (pr.archived || registered.has(`OpenAI:${pr.id}`)) continue;
    unregistered.push({ service: "OpenAI", externalId: pr.id, name: pr.name });
  }

  const rows = (teams ?? []).map((t) => {
    const teamKeys = (keys ?? []).filter((k) => k.team_id === t.id);
    return {
      id: t.id,
      name: t.name,
      active: teamKeys.filter((k) => k.status === "active").length,
      awaiting: teamKeys.filter((k) => k.status === "awaiting_key").length,
      unconfirmedEmergency: teamKeys.filter((k) => k.is_emergency && !k.emergency_confirmed).length,
    };
  });

  const totalAwaiting = rows.reduce((sum, r) => sum + r.awaiting, 0);

  return (
    <div className="flex flex-col gap-4">
      {totalAwaiting > 0 && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 dark:bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm">
            <span className="font-semibold">{totalAwaiting}</span> keys are awaiting registration. You can
            register them all from the approvals screen without moving between divisions.
          </span>
          <Link href="/admin/approvals" className="text-sm font-medium text-[var(--accent)] hover:underline shrink-0">
            Handle them on the approvals screen →
          </Link>
        </div>
      )}

      <UnregisteredScopeList
        scopes={unregistered}
        teams={(teams ?? []).map((t) => ({ id: t.id, name: t.name }))}
        projects={(projects ?? []).map((p) => ({ id: p.id, name: p.name, teamId: p.team_id }))}
      />

      <Card padded={false}>
        <div className="px-4 pt-4">
          <h2 className="text-sm font-medium">
            Keys by division
            <HelpTip text="Open a division to issue OpenRouter proxy keys, create Anthropic workspaces or OpenAI projects, and register console keys manually." />
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm mt-3">
            <thead>
              <tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]">
                <th className="px-4 py-3 font-medium">Division</th>
                <th className="px-4 py-3 font-medium text-right">Active</th>
                <th className="px-4 py-3 font-medium text-right">Awaiting registration</th>
                <th className="px-4 py-3 font-medium text-right">Unreviewed emergency</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.id}
                  className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-muted)]"
                >
                  <td className="px-4 py-3 whitespace-nowrap font-medium">
                    <Link href={`/admin/api-keys/${r.id}`} className="text-[var(--accent)] hover:underline">
                      {r.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.active}</td>
                  <td className="px-4 py-3 text-right">
                    {r.awaiting > 0 ? <Badge tone="warning">{r.awaiting}</Badge> : <span className="text-[var(--text-faint)]">-</span>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {r.unconfirmedEmergency > 0 ? (
                      <Badge tone="danger">{r.unconfirmedEmergency}</Badge>
                    ) : (
                      <span className="text-[var(--text-faint)]">-</span>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-[var(--text-faint)]">
                    No divisions registered.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
