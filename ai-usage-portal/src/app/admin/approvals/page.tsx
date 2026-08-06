import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import HelpTip from "@/components/help-tip";
import PendingApprovalCard, { type PendingProject } from "@/components/pending-approval-card";
import AdditionalKeyRequestCard, { type AdditionalKeyRequest } from "@/components/additional-key-request-card";
import AwaitingKeyCard, { type AwaitingKeyRow } from "@/components/awaiting-key-card";
import type { ConsoleService } from "@/lib/console-urls";
import EmergencyKeyCard, { type EmergencyKeyRow } from "@/components/emergency-key-card";
import PageHeader from "@/components/ui/PageHeader";
import type { AdditionalKeyService } from "@/app/admin/approvals-actions";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/");
  }

  const supabase = supabaseAdmin();
  const [{ data: pendingProjects }, { data: teams }, { data: emergencyKeys }, { data: projects }] =
    await Promise.all([
      supabase
        .from("projects")
        .select(
          "id, team_id, name, owner_name, owner_email, description, created_at, ai_advisory_note, wants_openrouter, requested_limit_usd, wants_anthropic, requested_anthropic_limit_usd, wants_openai, requested_openai_limit_usd, wants_gemini"
        )
        .eq("approval_status", "pending")
        .order("created_at", { ascending: true }),
      supabase.from("teams").select("id, name"),
      supabase
        .from("api_keys")
        .select("id, label, team_id, project_id, created_by, emergency_reason, emergency_requested_at")
        .eq("is_emergency", true)
        .eq("emergency_confirmed", false)
        .order("emergency_requested_at", { ascending: false }),
      supabase.from("projects").select("id, name, team_id"),
    ]);

  const { data: awaitingKeyRows } = await supabase
    .from("api_keys")
    .select("id, service, label, team_id, project_id, provider_hash, created_on")
    .eq("status", "awaiting_key")
    .order("created_on", { ascending: true });

  const [{ data: approvedProjects }, { data: allKeys }] = await Promise.all([
    supabase
      .from("projects")
      .select("id, name, team_id, requested_limit_usd, wants_openrouter, wants_anthropic, wants_openai, wants_gemini, wants_resend")
      .eq("approval_status", "approved"),
    supabase.from("api_keys").select("project_id, service, status").not("project_id", "is", null),
  ]);

  const teamNameById = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const projectNameById = new Map((projects ?? []).map((p) => [p.id, p.name]));

  const SERVICES: { service: AdditionalKeyService; wantsKey: string }[] = [
    { service: "OpenRouter", wantsKey: "wants_openrouter" },
    { service: "Anthropic", wantsKey: "wants_anthropic" },
    { service: "OpenAI", wantsKey: "wants_openai" },
    { service: "Gemini", wantsKey: "wants_gemini" },
    { service: "Resend", wantsKey: "wants_resend" },
  ];

  const additionalRequests: AdditionalKeyRequest[] = (approvedProjects ?? []).flatMap((p) => {
    const keysForProject = (allKeys ?? []).filter((k) => k.project_id === p.id);
    return SERVICES.flatMap(({ service, wantsKey }) => {
      if (!(p as unknown as Record<string, boolean>)[wantsKey]) return [];
      const forService = keysForProject.filter((k) => k.service === service);
      if (forService.some((k) => k.status !== "revoked")) return [];
      return [
        {
          projectId: p.id,
          projectName: p.name,
          teamName: teamNameById.get(p.team_id) ?? "-",
          service,
          requestedLimitUsd:
            service === "OpenRouter" && p.requested_limit_usd != null ? Number(p.requested_limit_usd) : null,
          isReissue: forService.length > 0,
        },
      ];
    });
  });

  const awaiting: AwaitingKeyRow[] = (awaitingKeyRows ?? []).map((k) => ({
    id: k.id,
    service: k.service as ConsoleService,
    label: k.label,
    teamName: teamNameById.get(k.team_id) ?? "-",
    projectName: k.project_id ? projectNameById.get(k.project_id) ?? null : null,
    externalId: k.provider_hash,
    createdOn: k.created_on,
  }));

  const pending: PendingProject[] = (pendingProjects ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    teamId: p.team_id,
    teamName: teamNameById.get(p.team_id) ?? "-",
    ownerName: p.owner_name,
    ownerEmail: p.owner_email,
    description: p.description,
    createdAt: p.created_at,
    aiAdvisoryNote: p.ai_advisory_note ?? null,
    wantsOpenRouter: p.wants_openrouter,
    requestedLimitUsd: p.requested_limit_usd != null ? Number(p.requested_limit_usd) : null,
    wantsAnthropic: p.wants_anthropic,
    requestedAnthropicLimitUsd: p.requested_anthropic_limit_usd != null ? Number(p.requested_anthropic_limit_usd) : null,
    wantsOpenAi: p.wants_openai,
    requestedOpenAiLimitUsd: p.requested_openai_limit_usd != null ? Number(p.requested_openai_limit_usd) : null,
    wantsGemini: p.wants_gemini,
  }));

  const emergency: EmergencyKeyRow[] = (emergencyKeys ?? []).map((k) => ({
    id: k.id,
    label: k.label,
    teamName: teamNameById.get(k.team_id) ?? "-",
    projectName: k.project_id ? projectNameById.get(k.project_id) ?? null : null,
    createdBy: k.created_by ?? "-",
    emergencyReason: k.emergency_reason ?? "-",
    emergencyRequestedAt: k.emergency_requested_at,
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={
          <>
            Pending approvals
            <HelpTip text="Newly registered projects must be approved here before a key is issued. Set the monthly limit at the same time. Keys released through emergency issue still need reviewing afterwards." />
          </>
        }
        subtitle="When Business Support approves a project and sets its limit, the key is issued immediately."
      />

      {emergency.length > 0 && (
        <div>
          <h2 className="text-sm font-medium mb-3">
            Emergency issues — review required
            <HelpTip text="Keys released by staff who could not wait for approval. The reason and time are recorded; marking one reviewed emails the requester asking them to switch to a permanent key." />
          </h2>
          <div className="flex flex-col gap-3">
            {emergency.map((row) => (
              <EmergencyKeyCard key={row.id} row={row} />
            ))}
          </div>
        </div>
      )}

      {awaiting.length > 0 && (
        <div>
          <h2 className="text-sm font-medium mb-3">
            Awaiting key registration ({awaiting.length})
            <HelpTip text="The workspace or project has been created and only the key itself is missing. Issue it in the console and paste it in here — there is no need to open the per-division API key screen." />
          </h2>
          <div className="flex flex-col gap-3">
            {awaiting.map((row) => (
              <AwaitingKeyCard key={row.id} row={row} />
            ))}
          </div>
        </div>
      )}

      {additionalRequests.length > 0 && (
        <div>
          <h2 className="text-sm font-medium mb-3">
            Additional key requests ({additionalRequests.length})
            <HelpTip text="Already-approved projects asking for a key on another service, or a replacement for one that was revoked. Approving here issues an OpenRouter key immediately; for Anthropic and OpenAI it creates the workspace or project." />
          </h2>
          <div className="flex flex-col gap-3">
            {additionalRequests.map((r) => (
              <AdditionalKeyRequestCard key={`${r.projectId}-${r.service}`} request={r} />
            ))}
          </div>
        </div>
      )}

      <div>
        <h2 className="text-sm font-medium mb-3">Projects awaiting approval ({pending.length})</h2>
        <div className="flex flex-col gap-3">
          {pending.map((p) => (
            <PendingApprovalCard key={p.id} project={p} />
          ))}
          {pending.length === 0 && (
            <p className="text-sm text-[var(--text-faint)]">No projects are awaiting approval.</p>
          )}
        </div>
      </div>

    </div>
  );
}
