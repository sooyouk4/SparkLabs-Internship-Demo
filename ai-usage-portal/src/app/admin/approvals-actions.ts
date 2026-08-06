"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { issueProxyKey, createAnthropicTeamWorkspace, createOpenAITeamProject } from "@/app/api-keys/actions";
import { sendEmailSafe } from "@/lib/email";
import { fetchOpenRouterRemainingCredits } from "@/lib/openrouter";

async function assertAdmin() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    throw new Error("Only Business Support administrators can do this.");
  }
  return session;
}

function portalUrl() {
  return "http://localhost:3000";
}

async function notifyOwner(ownerEmail: string | null, subject: string, html: string) {
  await sendEmailSafe({ to: ownerEmail ? [ownerEmail] : [], subject, html });
}

export type ApproveLimits = {
  openrouterLimitUsd: number | null;
  anthropicLimitUsd: number | null;
  openaiLimitUsd: number | null;
};

export type ApproveResult =
  | { ok: true; fullKey: string | null }
  | { ok: false; error: string; insufficientFunds?: { service: string; remainingUsd: number; requestedUsd: number } };

async function checkOpenRouterFunds(
  requestedUsd: number | null
): Promise<{ service: string; remainingUsd: number; requestedUsd: number } | null> {
  if (requestedUsd == null) return null;
  try {
    const remaining = await fetchOpenRouterRemainingCredits();
    if (remaining < requestedUsd) {
      return { service: "OpenRouter", remainingUsd: remaining, requestedUsd };
    }
    return null;
  } catch {
    return null;
  }
}

export async function approveProjectAndIssueKey(projectId: string, limits: ApproveLimits): Promise<ApproveResult> {
  const session = await assertAdmin();

  try {
    const supabase = supabaseAdmin();
    const { data: project, error: fetchError } = await supabase
      .from("projects")
      .select("id, team_id, name, owner_email, wants_openrouter, wants_anthropic, wants_openai, teams:team_id(name)")
      .eq("id", projectId)
      .single();
    if (fetchError || !project) return { ok: false, error: "Project not found." };

    const teamName = (project.teams as unknown as { name: string } | null)?.name ?? "-";

    if (project.wants_openrouter) {
      const shortfall = await checkOpenRouterFunds(limits.openrouterLimitUsd);
      if (shortfall) {
        return {
          ok: false,
          error: `The remaining OpenRouter credit ($${shortfall.remainingUsd.toFixed(2)}) is below the requested limit ($${shortfall.requestedUsd.toFixed(2)}). Top up the account first.`,
          insufficientFunds: shortfall,
        };
      }
    }

    let fullKey: string | null = null;
    if (project.wants_openrouter) {
      const result = await issueProxyKey(project.team_id, teamName, project.id, project.name, limits.openrouterLimitUsd);
      if (!result.ok) return result;
      fullKey = result.fullKey;
    }

    const { error } = await supabase
      .from("projects")
      .update({
        approval_status: "approved",
        approved_by: session?.user?.email ?? "unknown",
        approved_at: new Date().toISOString(),
      })
      .eq("id", projectId);
    if (error) return { ok: false, error: error.message };

    const { data: existingDirectKeys } = await supabase
      .from("api_keys")
      .select("service")
      .eq("project_id", project.id)
      .in("service", ["Anthropic", "OpenAI"])
      .neq("status", "revoked");
    const hasAnthropic = (existingDirectKeys ?? []).some((k) => k.service === "Anthropic");
    const hasOpenAI = (existingDirectKeys ?? []).some((k) => k.service === "OpenAI");

    if (project.wants_anthropic && !hasAnthropic) {
      try {
        await createAnthropicTeamWorkspace(project.team_id, project.id, project.name);
      } catch {
      }
    }
    if (project.wants_openai && !hasOpenAI) {
      try {
        await createOpenAITeamProject(project.team_id, project.id, project.name);
      } catch {
      }
    }

    await notifyOwner(
      project.owner_email,
      `✅ The project "${project.name}" has been approved`,
      `<div style="font-family:sans-serif;font-size:14px;color:#18181b;">
        <p>The project "${project.name}" has been approved and an API key issued.</p>
        <p><a href="${portalUrl()}/api-keys/${project.team_id}" style="color:#4f46e5;">Copy the key in the portal →</a></p>
      </div>`
    );

    revalidatePath("/admin/approvals");
    revalidatePath("/projects");
    revalidatePath("/api-keys");
    return { ok: true, fullKey };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export type AdditionalKeyService = "OpenRouter" | "Anthropic" | "OpenAI" | "Gemini" | "Resend";

export async function approveAdditionalKey(
  projectId: string,
  service: AdditionalKeyService,
  limitUsd: number | null
): Promise<{ ok: true; fullKey: string | null } | { ok: false; error: string }> {
  await assertAdmin();

  const supabase = supabaseAdmin();
  const { data: project, error: fetchError } = await supabase
    .from("projects")
    .select("id, team_id, name, owner_email, teams:team_id(name)")
    .eq("id", projectId)
    .single();
  if (fetchError || !project) return { ok: false, error: "Project not found." };
  const teamName = (project.teams as unknown as { name: string } | null)?.name ?? "-";

  try {
    if (service === "OpenRouter") {
      const shortfall = await checkOpenRouterFunds(limitUsd);
      if (shortfall) {
        return {
          ok: false,
          error: `The remaining OpenRouter credit ($${shortfall.remainingUsd.toFixed(2)}) is below the requested limit ($${shortfall.requestedUsd.toFixed(2)}). Top up the account first.`,
        };
      }
      const result = await issueProxyKey(project.team_id, teamName, project.id, project.name, limitUsd);
      if (!result.ok) return result;
      await notifyOwner(
        project.owner_email,
        `✅ An OpenRouter key has been issued for "${project.name}"`,
        `<div style="font-family:sans-serif;font-size:14px;color:#18181b;">
          <p>The OpenRouter key you requested has been issued.</p>
          <p><a href="${portalUrl()}/api-keys/${project.team_id}" style="color:#4f46e5;">Copy the key in the portal →</a></p>
        </div>`
      );
      revalidatePath("/admin/approvals");
      revalidatePath("/api-keys");
      revalidatePath(`/projects/${projectId}`);
      return { ok: true, fullKey: result.fullKey };
    }

    if (service === "Anthropic") {
      const res = await createAnthropicTeamWorkspace(project.team_id, project.id, project.name);
      if (!res.ok) return res;
    } else if (service === "OpenAI") {
      const res = await createOpenAITeamProject(project.team_id, project.id, project.name);
      if (!res.ok) return res;
    }

    revalidatePath("/admin/approvals");
    revalidatePath("/admin/api-keys");
    revalidatePath(`/projects/${projectId}`);
    return { ok: true, fullKey: null };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export async function dismissAdditionalKeyRequest(
  projectId: string,
  service: AdditionalKeyService
): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertAdmin();

  const column = {
    OpenRouter: "wants_openrouter",
    Anthropic: "wants_anthropic",
    OpenAI: "wants_openai",
    Gemini: "wants_gemini",
    Resend: "wants_resend",
  }[service];

  const supabase = supabaseAdmin();
  const { error } = await supabase
    .from("projects")
    .update({ [column]: false, updated_at: new Date().toISOString() })
    .eq("id", projectId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/admin/approvals");
  revalidatePath(`/projects/${projectId}`);
  return { ok: true };
}

export async function rejectProject(projectId: string) {
  const session = await assertAdmin();
  const supabase = supabaseAdmin();
  const { data: project } = await supabase
    .from("projects")
    .select("name, owner_email")
    .eq("id", projectId)
    .single();

  const { error } = await supabase
    .from("projects")
    .update({
      approval_status: "rejected",
      approved_by: session?.user?.email ?? "unknown",
      approved_at: new Date().toISOString(),
    })
    .eq("id", projectId);
  if (error) throw new Error(error.message);

  await notifyOwner(
    project?.owner_email ?? null,
    `The project "${project?.name ?? "Project"}" has been rejected`,
    `<div style="font-family:sans-serif;font-size:14px;color:#18181b;">
      <p>The registration for "${project?.name ?? ""}" has been rejected. Please contact Business Support with any questions.</p>
    </div>`
  );

  revalidatePath("/admin/approvals");
  revalidatePath("/projects");
}

export async function confirmEmergencyKey(apiKeyId: string) {
  const session = await assertAdmin();
  const supabase = supabaseAdmin();
  const { data: key } = await supabase
    .from("api_keys")
    .select("team_id, label, created_by")
    .eq("id", apiKeyId)
    .single();

  const { error } = await supabase
    .from("api_keys")
    .update({
      emergency_confirmed: true,
      emergency_confirmed_by: session?.user?.email ?? "unknown",
      emergency_confirmed_at: new Date().toISOString(),
    })
    .eq("id", apiKeyId);
  if (error) throw new Error(error.message);

  if (key?.created_by && key.team_id) {
    await notifyOwner(
      key.created_by,
      `Your emergency issue has been reviewed — please switch to a permanent key`,
      `<div style="font-family:sans-serif;font-size:14px;color:#18181b;">
        <p>Business Support has reviewed your emergency use of "${key.label ?? "the API key"}".</p>
        <p>If the project has since been formally approved, please switch from the emergency key to the project's own approved API key.</p>
        <p><a href="${portalUrl()}/api-keys/${key.team_id}" style="display:inline-block;padding:10px 16px;background:#4f46e5;color:#fff;border-radius:8px;text-decoration:none;">View the approved API key →</a></p>
      </div>`
    );
  }

  revalidatePath("/api-keys");
  revalidatePath("/admin/approvals");
}

