"use server";

import { revalidatePath } from "next/cache";
import { maskSecretForDisplay } from "@/lib/mask-secret";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { createOpenRouterProxyKey, maskOpenRouterKey, revokeOpenRouterProxyKey } from "@/lib/openrouter";
import { createAnthropicWorkspace } from "@/lib/anthropic";
import { createOpenAIProject } from "@/lib/openai";
import { getAdminCostKey } from "@/lib/provider-accounts";

async function assertAdmin() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    throw new Error("Only administrators can do this.");
  }
  return session;
}

export async function issueProxyKey(
  teamId: string,
  teamName: string,
  projectId: string,
  projectName: string,
  limitUsd: number | null
): Promise<{ ok: true; fullKey: string } | { ok: false; error: string }> {
  const session = await assertAdmin();
  if (!projectId) return { ok: false, error: "Select a project." };

  try {
    const label = `${projectName} proxy key`;
    const { hash, fullKey } = await createOpenRouterProxyKey(
      `spark-labs-${projectName ?? teamName}`,
      limitUsd ?? undefined
    );

    const supabase = supabaseAdmin();
    const { error } = await supabase.from("api_keys").insert({
      service: "OpenRouter",
      label,
      masked_key: maskOpenRouterKey(fullKey),
      full_key: fullKey,
      team_id: teamId,
      project_id: projectId,
      provider_hash: hash,
      limit_usd: limitUsd,
      scope: projectName ? `${projectName} only` : `${teamName} — division wide`,
      status: "active",
      created_by: session?.user?.email ?? "unknown",
      created_on: new Date().toISOString().slice(0, 10),
    });
    if (error) return { ok: false, error: error.message };

    revalidatePath("/api-keys");
    revalidatePath("/projects");
    return { ok: true, fullKey };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export async function recordKeyCopy(
  apiKeyId: string,
  projectId: string,
  purpose: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "You must be signed in." };
  if (!projectId) return { ok: false, error: "Select a project." };
  if (!purpose.trim()) return { ok: false, error: "Enter a purpose." };

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("key_copy_log").insert({
    api_key_id: apiKeyId,
    project_id: projectId,
    purpose: purpose.trim(),
    copied_by: session.user.email ?? "unknown",
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/projects");
  return { ok: true };
}

export async function revokeTeamProxyKey(
  id: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertAdmin();
  try {
    const supabase = supabaseAdmin();
    const { data: row, error: fetchError } = await supabase
      .from("api_keys")
      .select("provider_hash")
      .eq("id", id)
      .single();
    if (fetchError) return { ok: false, error: fetchError.message };

    if (row?.provider_hash) {
      await revokeOpenRouterProxyKey(row.provider_hash);
    }

    const { error } = await supabase.from("api_keys").update({ status: "revoked", full_key: null }).eq("id", id);
    if (error) return { ok: false, error: error.message };

    revalidatePath("/api-keys");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export async function createAnthropicTeamWorkspace(
  teamId: string,
  projectId: string,
  projectName: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await assertAdmin();

  try {
    const { workspaceId } = await createAnthropicWorkspace(
      `${projectName}`,
      (await getAdminCostKey("anthropic")) ?? undefined
    );

    const supabase = supabaseAdmin();
    const { error } = await supabase.from("api_keys").insert({
      service: "Anthropic",
      label: `${projectName} workspace`,
      masked_key: "(awaiting key)",
      full_key: null,
      team_id: teamId,
      project_id: projectId,
      provider_hash: workspaceId,
      status: "awaiting_key",
      created_by: session?.user?.email ?? "unknown",
      created_on: new Date().toISOString().slice(0, 10),
    });
    if (error) return { ok: false, error: error.message };

    revalidatePath("/api-keys");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export async function createOpenAITeamProject(
  teamId: string,
  projectId: string,
  projectName: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await assertAdmin();

  try {
    const { projectId: openaiProjectId } = await createOpenAIProject(`${projectName}`, (await getAdminCostKey("openai")) ?? undefined);

    const supabase = supabaseAdmin();
    const { error } = await supabase.from("api_keys").insert({
      service: "OpenAI",
      label: `${projectName} project`,
      masked_key: "(awaiting key)",
      full_key: null,
      team_id: teamId,
      project_id: projectId,
      provider_hash: openaiProjectId,
      status: "awaiting_key",
      created_by: session?.user?.email ?? "unknown",
      created_on: new Date().toISOString().slice(0, 10),
    });
    if (error) return { ok: false, error: error.message };

    revalidatePath("/api-keys");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export async function registerDirectApiKey(
  teamId: string,
  service: "Anthropic" | "OpenAI" | "Resend" | "Gemini",
  label: string,
  externalId: string,
  fullKey: string,
  projectId: string | null,
  isEmergency = false
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await assertAdmin();
  if (!label.trim()) return { ok: false, error: "Enter a label." };
  if (!fullKey.trim()) return { ok: false, error: "Enter the key value." };
  if (isEmergency && projectId) return { ok: false, error: "Emergency keys cannot be tied to a single project — they are division-wide." };

  const masked = maskSecretForDisplay(service, fullKey.trim());

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("api_keys").insert({
    service,
    label: label.trim(),
    masked_key: masked,
    full_key: fullKey.trim(),
    team_id: teamId,
    project_id: projectId || null,
    provider_hash: externalId.trim() || null,
    status: "active",
    is_emergency: isEmergency,
    created_by: session?.user?.email ?? "unknown",
    created_on: new Date().toISOString().slice(0, 10),
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/api-keys");
  return { ok: true };
}

export async function fillInDirectApiKey(
  id: string,
  fullKey: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertAdmin();
  if (!fullKey.trim()) return { ok: false, error: "Enter the key value." };

  const supabase = supabaseAdmin();
  const { data: row } = await supabase.from("api_keys").select("service").eq("id", id).single();
  const service = row?.service === "OpenAI" ? "OpenAI" : "Anthropic";
  const tail = fullKey.trim().slice(-4);
  const masked = `${service === "Anthropic" ? "sk-ant-" : "sk-"}${"•".repeat(12)}${tail}`;

  const { error } = await supabase
    .from("api_keys")
    .update({ full_key: fullKey.trim(), masked_key: masked, status: "active" })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/api-keys");
  return { ok: true };
}

export async function updateDirectApiKeyExternalId(
  id: string,
  externalId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertAdmin();
  if (!externalId.trim()) return { ok: false, error: "Enter the workspace or project ID." };

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("api_keys").update({ provider_hash: externalId.trim() }).eq("id", id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/api-keys");
  revalidatePath("/admin/api-keys");
  return { ok: true };
}

export async function updateDirectApiKeyLabel(id: string, label: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertAdmin();
  if (!label.trim()) return { ok: false, error: "Enter a label." };

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("api_keys").update({ label: label.trim() }).eq("id", id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/api-keys");
  revalidatePath("/admin/api-keys");
  revalidatePath("/usage");
  return { ok: true };
}

export async function revokeDirectApiKey(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertAdmin();
  const supabase = supabaseAdmin();
  const { error } = await supabase.from("api_keys").update({ status: "revoked", full_key: null }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/api-keys");
  return { ok: true };
}

export async function registerExistingScope(params: {
  service: "Anthropic" | "OpenAI";
  externalId: string;
  name: string;
  teamId: string;
  projectId: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await assertAdmin();
  const { service, externalId, name, teamId, projectId } = params;
  if (!externalId.trim()) return { ok: false, error: "No workspace or project ID is set." };
  if (!teamId) return { ok: false, error: "Select a division." };

  const supabase = supabaseAdmin();

  const { data: existing } = await supabase
    .from("api_keys")
    .select("id")
    .eq("service", service)
    .eq("provider_hash", externalId.trim())
    .neq("status", "revoked")
    .maybeSingle();
  if (existing) return { ok: false, error: "That workspace or project is already registered." };

  const { error } = await supabase.from("api_keys").insert({
    service,
    label: name.trim() || externalId.trim(),
    masked_key: "(awaiting key)",
    full_key: null,
    team_id: teamId,
    project_id: projectId,
    provider_hash: externalId.trim(),
    status: "awaiting_key",
    created_by: session?.user?.email ?? "unknown",
    created_on: new Date().toISOString().slice(0, 10),
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/admin/api-keys");
  revalidatePath("/admin/approvals");
  revalidatePath("/usage");
  return { ok: true };
}

export async function revokeKeysBulk(
  ids: string[]
): Promise<{ ok: true; revoked: number; failed: { id: string; error: string }[] } | { ok: false; error: string }> {
  try {
    await assertAdmin();
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
  if (ids.length === 0) return { ok: true, revoked: 0, failed: [] };

  const supabase = supabaseAdmin();
  const { data: rows, error: fetchError } = await supabase
    .from("api_keys")
    .select("id, service, provider_hash")
    .in("id", ids);
  if (fetchError) return { ok: false, error: fetchError.message };

  let revoked = 0;
  const failed: { id: string; error: string }[] = [];

  for (const row of rows ?? []) {
    try {
      if (row.service === "OpenRouter" && row.provider_hash) {
        await revokeOpenRouterProxyKey(row.provider_hash);
      }
      const { error } = await supabase
        .from("api_keys")
        .update({ status: "revoked", full_key: null })
        .eq("id", row.id);
      if (error) throw new Error(error.message);
      revoked += 1;
    } catch (err) {
      failed.push({ id: row.id, error: String(err instanceof Error ? err.message : err) });
    }
  }

  revalidatePath("/admin/stale-keys");
  revalidatePath("/admin/api-keys");
  revalidatePath("/api-keys");
  return { ok: true, revoked, failed };
}
