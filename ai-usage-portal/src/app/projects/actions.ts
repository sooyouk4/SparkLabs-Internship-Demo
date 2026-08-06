"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { openAiChatCompletion } from "@/lib/openai";
import { sendJandiMessage } from "@/lib/jandi";
import { createOpenRouterProxyKey, maskOpenRouterKey } from "@/lib/openrouter";
import { buildApprovalAdvisory } from "@/lib/project-advisory";
import { sendEmailSafe } from "@/lib/email";
import { getAdminNotifyEmails } from "@/lib/admins";
import { LINK_TYPE_ORDER, sortProjectLinks, type ProjectLink } from "@/lib/project-links";

const PORTAL_URL =
  "http://localhost:3000";

function emailButton(href: string, label: string) {
  return `<p><a href="${href}" style="display:inline-block;padding:10px 16px;background:#4f46e5;color:#fff;border-radius:8px;text-decoration:none;font-size:14px;">${label}</a></p>`;
}

const LINK_TYPES = LINK_TYPE_ORDER;

function parseLinks(raw: string): ProjectLink[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cleaned = parsed
      .filter(
        (l): l is ProjectLink =>
          l && typeof l.url === "string" && l.url.trim() && LINK_TYPES.includes(l.type)
      )
      .map((l) => ({
        type: l.type,
        url: l.url.trim(),
        ...(l.type === "custom" && l.label ? { label: String(l.label).trim() } : {}),
      }));
    return sortProjectLinks(cleaned);
  } catch {
    return [];
  }
}

export async function createProject(formData: FormData): Promise<string> {
  const session = await auth();
  if (!session?.user) throw new Error("You must be signed in.");

  const teamId = String(formData.get("teamId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const ownerName = String(formData.get("ownerName") ?? "").trim();
  const ownerEmail = String(formData.get("ownerEmail") ?? "").trim();
  const links = parseLinks(String(formData.get("links") ?? "[]"));
  const description = String(formData.get("description") ?? "").trim();

  const wantsOpenRouter = formData.get("wants_openrouter") === "on";
  const wantsAnthropic = formData.get("wants_anthropic") === "on";
  const wantsOpenAI = formData.get("wants_openai") === "on";
  const wantsResend = formData.get("wants_resend") === "on";
  const wantsGemini = formData.get("wants_gemini") === "on";
  const openRouterLimitRaw = String(formData.get("openrouter_limit_usd") ?? "").trim();
  const anthropicLimitRaw = String(formData.get("anthropic_limit_usd") ?? "").trim();
  const openAiLimitRaw = String(formData.get("openai_limit_usd") ?? "").trim();
  const requestedLimitUsd = wantsOpenRouter && openRouterLimitRaw ? Number(openRouterLimitRaw) : null;
  const requestedAnthropicLimitUsd = wantsAnthropic && anthropicLimitRaw ? Number(anthropicLimitRaw) : null;
  const requestedOpenAiLimitUsd = wantsOpenAI && openAiLimitRaw ? Number(openAiLimitRaw) : null;

  if (!teamId || !name || !ownerName || !ownerEmail || !description) {
    throw new Error("Division, project name, owner name, owner email and description are all required.");
  }
  if (!wantsOpenRouter && !wantsAnthropic && !wantsOpenAI && !wantsResend && !wantsGemini) {
    throw new Error("Select at least one type of key.");
  }

  const supabase = supabaseAdmin();
  const { data: team } = await supabase.from("teams").select("name").eq("id", teamId).single();

  const { data: project, error } = await supabase
    .from("projects")
    .insert({
      team_id: teamId,
      name,
      owner_name: ownerName,
      owner_email: ownerEmail,
      links,
      description,
      wants_openrouter: wantsOpenRouter,
      requested_limit_usd: requestedLimitUsd,
      wants_anthropic: wantsAnthropic,
      requested_anthropic_limit_usd: requestedAnthropicLimitUsd,
      wants_openai: wantsOpenAI,
      requested_openai_limit_usd: requestedOpenAiLimitUsd,
      wants_resend: wantsResend,
      wants_gemini: wantsGemini,
      created_by: session.user.email ?? "unknown",
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  const advisory = await buildApprovalAdvisory({
    name,
    description,
    teamName: team?.name ?? "-",
    requestedLimitUsd,
  });
  if (advisory) {
    await supabase.from("projects").update({ ai_advisory_note: advisory }).eq("id", project.id);
  }

  const requestedServicesText = [
    wantsOpenRouter && `OpenRouter (${requestedLimitUsd != null ? `$${requestedLimitUsd.toLocaleString("en-US")}` : "no limit requested"})`,
    wantsAnthropic && `Anthropic (${requestedAnthropicLimitUsd != null ? `$${requestedAnthropicLimitUsd.toLocaleString("en-US")}` : "no limit requested"})`,
    wantsOpenAI && `OpenAI (${requestedOpenAiLimitUsd != null ? `$${requestedOpenAiLimitUsd.toLocaleString("en-US")}` : "no limit requested"})`,
    wantsResend && "Resend",
    wantsGemini && "Gemini",
  ]
    .filter(Boolean)
    .join(", ");

  try {
    await sendJandiMessage(
      `📋 New project registered — approval required\n` +
        `Project: ${name}\nDivision: ${team?.name ?? "-"}\nOwner: ${ownerName} (${ownerEmail})\nDescription: ${description}\n` +
        `Keys requested: ${requestedServicesText}\n` +
        (advisory ? `🤖 Advisory note: ${advisory}\n` : "") +
        `Review and issue keys: ${PORTAL_URL}/admin/approvals`,
      "#e0b754"
    );
  } catch {
  }

  await sendEmailSafe({
    to: [ownerEmail],
    subject: `Project "${name}" has been submitted`,
    html: `<div style="font-family:sans-serif;font-size:14px;color:#18181b;">
      <p>Your registration request for the project "${name}" has been received.</p>
      <p style="color:#71717a;font-size:13px;">Division: ${team?.name ?? "-"} · Keys requested: ${requestedServicesText}</p>
      <p>We will email you again once Business Support has approved it.</p>
    </div>`,
  });
  await sendEmailSafe({
    to: getAdminNotifyEmails(),
    subject: `[Approval required] New project "${name}"`,
    html: `<div style="font-family:sans-serif;font-size:14px;color:#18181b;">
      <p>The project "${name}" has been registered and needs approval.</p>
      <p style="color:#71717a;font-size:13px;">Division: ${team?.name ?? "-"} · Owner: ${ownerName} (${ownerEmail})<br/>Description: ${description}<br/>Keys requested: ${requestedServicesText}</p>
      ${emailButton(`${PORTAL_URL}/admin/approvals`, "Go to approvals →")}
    </div>`,
  });

  revalidatePath("/projects");
  revalidatePath("/admin");
  revalidatePath("/admin/approvals");
  revalidatePath("/topup-requests");
  revalidatePath("/api-keys");

  return project.id;
}

async function notifyEmergencyKeyRequested(params: {
  requesterEmail: string | null;
  teamName: string;
  projectName: string;
  reason: string;
}) {
  const { requesterEmail, teamName, projectName, reason } = params;
  if (requesterEmail) {
    await sendEmailSafe({
      to: [requesterEmail],
      subject: `Emergency issue request received for "${projectName}"`,
      html: `<div style="font-family:sans-serif;font-size:14px;color:#18181b;">
        <p>An emergency API key issue for "${projectName}" (${teamName}) has been recorded.</p>
        <p style="color:#71717a;font-size:13px;">Reason: ${reason}</p>
        <p>Business Support will review it during working hours.</p>
      </div>`,
    });
  }
  await sendEmailSafe({
    to: getAdminNotifyEmails(),
    subject: `[Review required] Emergency API key issued for "${projectName}"`,
    html: `<div style="font-family:sans-serif;font-size:14px;color:#18181b;">
      <p>An emergency API key was issued for "${projectName}" (${teamName}).</p>
      <p style="color:#71717a;font-size:13px;">Requested by: ${requesterEmail ?? "-"}<br/>Reason: ${reason}</p>
      ${emailButton(`${PORTAL_URL}/admin/approvals`, "Go to review →")}
    </div>`,
  });
}

export async function requestEmergencyKey(
  projectId: string,
  teamId: string,
  teamName: string,
  projectName: string,
  reason: string
): Promise<{ ok: true; fullKey: string } | { ok: false; error: string }> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "You must be signed in." };
  if (!reason.trim()) return { ok: false, error: "Enter a reason for the emergency issue." };

  try {
    const { hash, fullKey } = await createOpenRouterProxyKey(`spark-labs-${projectName}-emergency`);
    const supabase = supabaseAdmin();
    const { error } = await supabase.from("api_keys").insert({
      service: "OpenRouter",
      label: `${projectName} proxy key (emergency)`,
      masked_key: maskOpenRouterKey(fullKey),
      full_key: fullKey,
      team_id: teamId,
      project_id: projectId,
      provider_hash: hash,
      scope: `${projectName} only (emergency issue)`,
      status: "active",
      is_emergency: true,
      emergency_reason: reason.trim(),
      emergency_requested_at: new Date().toISOString(),
      created_by: session.user.email ?? "unknown",
      created_on: new Date().toISOString().slice(0, 10),
    });
    if (error) return { ok: false, error: error.message };

    try {
      await sendJandiMessage(
        `🚨 Emergency API key issued (approval queue bypassed)\n` +
          `Project: ${projectName}\nDivision: ${teamName}\nRequested by: ${session.user.email}\nReason: ${reason.trim()}\n` +
          `Time: ${new Date().toLocaleString("en-US")}\n` +
          `→ Business Support will review this during working hours: ${PORTAL_URL}/admin/approvals`,
        "#dc2626"
      );
    } catch {
    }
    await notifyEmergencyKeyRequested({
      requesterEmail: session.user.email ?? null,
      teamName,
      projectName,
      reason: reason.trim(),
    });

    revalidatePath("/api-keys");
    revalidatePath("/admin/approvals");
    return { ok: true, fullKey };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export async function requestEmergencyDirectKey(
  teamId: string,
  teamName: string,
  service: "Anthropic" | "OpenAI" | "Gemini",
  projectId: string,
  projectName: string,
  reason: string
): Promise<{ ok: true; fullKey: string } | { ok: false; error: string }> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "You must be signed in." };
  if (!reason.trim()) return { ok: false, error: "Enter a reason for the emergency issue." };

  try {
    const supabase = supabaseAdmin();
    const { data: emergencyKey, error: fetchError } = await supabase
      .from("api_keys")
      .select("id, full_key")
      .eq("team_id", teamId)
      .eq("service", service)
      .eq("is_emergency", true)
      .eq("status", "active")
      .is("project_id", null)
      .limit(1)
      .maybeSingle();
    if (fetchError) return { ok: false, error: fetchError.message };
    if (!emergencyKey) {
      return {
        ok: false,
        error: `This division has no ${service} emergency key registered yet. Please contact Business Support.`,
      };
    }

    const fullKey = emergencyKey.full_key;
    if (!fullKey) return { ok: false, error: "The emergency key value could not be read. Please contact Business Support." };

    const { error: logError } = await supabase.from("key_copy_log").insert({
      api_key_id: emergencyKey.id,
      project_id: projectId,
      copied_by: session.user.email ?? "unknown",
      purpose: `[Emergency] ${reason.trim()}`,
    });
    if (logError) return { ok: false, error: logError.message };

    try {
      await sendJandiMessage(
        `🚨 ${service} emergency key used (division-wide emergency key)\n` +
          `Project: ${projectName}\nDivision: ${teamName}\nRequested by: ${session.user.email}\nReason: ${reason.trim()}\n` +
          `Time: ${new Date().toLocaleString("en-US")}\n` +
          `→ This used the division's existing emergency key rather than issuing a new one: ${PORTAL_URL}/api-keys/${teamId}`,
        "#dc2626"
      );
    } catch {
    }
    await notifyEmergencyKeyRequested({
      requesterEmail: session.user.email ?? null,
      teamName,
      projectName,
      reason: reason.trim(),
    });

    revalidatePath(`/projects/${projectId}`);
    return { ok: true, fullKey };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export async function createProjectAndRequestEmergencyKey(
  teamId: string,
  teamName: string,
  service: "OpenRouter" | "Anthropic" | "OpenAI" | "Gemini",
  name: string,
  description: string,
  ownerName: string,
  ownerEmail: string,
  url: string,
  reason: string
): Promise<{ ok: true; fullKey: string; projectId: string } | { ok: false; error: string }> {
  const links: ProjectLink[] = url.trim() ? [{ type: "website", url: url.trim() }] : [];
  const session = await auth();
  if (!session?.user) return { ok: false, error: "You must be signed in." };
  if (!name.trim() || !description.trim()) return { ok: false, error: "Enter a project name and description." };
  if (!ownerName.trim() || !ownerEmail.trim()) return { ok: false, error: "Enter the owner name and email address." };
  if (!reason.trim()) return { ok: false, error: "Enter a reason for the emergency issue." };

  const supabase = supabaseAdmin();

  const { data: project, error } = await supabase
    .from("projects")
    .insert({
      team_id: teamId,
      name: name.trim(),
      owner_name: ownerName.trim(),
      owner_email: ownerEmail.trim(),
      links,
      description: description.trim(),
      wants_openrouter: service === "OpenRouter",
      wants_anthropic: service === "Anthropic",
      wants_openai: service === "OpenAI",
      wants_gemini: service === "Gemini",
      created_by: session.user.email ?? "unknown",
    })
    .select("id")
    .single();
  if (error || !project) return { ok: false, error: error?.message ?? "Could not create the project." };

  try {
    await sendJandiMessage(
      `📋 New project registered with an emergency issue — approval required\n` +
        `Project: ${name}\nDivision: ${teamName}\nOwner: ${ownerName} (${ownerEmail})\nDescription: ${description}\n` +
        `→ An emergency key is already issued and in use. Formal approval is still needed: ${PORTAL_URL}/admin/approvals`,
      "#e0b754"
    );
  } catch {
  }
  await sendEmailSafe({
    to: getAdminNotifyEmails(),
    subject: `[Approval required] New project "${name}" (with emergency issue)`,
    html: `<div style="font-family:sans-serif;font-size:14px;color:#18181b;">
      <p>The project "${name}" was registered alongside an emergency key issue and needs approval.</p>
      <p style="color:#71717a;font-size:13px;">Division: ${teamName} · Owner: ${ownerName} (${ownerEmail})<br/>Description: ${description}</p>
      ${emailButton(`${PORTAL_URL}/admin/approvals`, "Go to approvals →")}
    </div>`,
  });

  revalidatePath("/admin/approvals");
  revalidatePath("/projects");

  const emergencyResult =
    service === "OpenRouter"
      ? await requestEmergencyKey(project.id, teamId, teamName, name.trim(), reason)
      : await requestEmergencyDirectKey(teamId, teamName, service, project.id, name.trim(), reason);

  if (!emergencyResult.ok) return { ok: false, error: emergencyResult.error };
  return { ok: true, fullKey: emergencyResult.fullKey, projectId: project.id };
}

const ESTIMATE_SYSTEM_PROMPT = `You estimate how much working time an internal AI project saves.
You are given the project description and the number of real AI requests over the last 30 days.
Based on the description, make a reasonable assumption about how many minutes the same work would
have taken a person per request, and state that assumption. Do not estimate money — time only.
Reply with this JSON object and nothing else:
{"assumption": "one sentence giving the minutes saved per request and why", "perRequestMinutes": number}`;

export async function estimateProjectImpact(
  projectId: string,
  totalRequests: number
): Promise<{ ok: true; note: string } | { ok: false; error: string }> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "You must be signed in." };

  try {
    const supabase = supabaseAdmin();
    const { data: project, error: fetchError } = await supabase
      .from("projects")
      .select("name, description")
      .eq("id", projectId)
      .single();
    if (fetchError || !project) return { ok: false, error: "Project not found." };

    if (totalRequests <= 0) {
      return {
        ok: false,
        error: "There is no usage data from the last 30 days to estimate from. Run some requests through this project first.",
      };
    }

    const userContent = JSON.stringify({
      projectName: project.name,
      description: project.description,
      last30DaysRequests: totalRequests,
    });

    const raw = await openAiChatCompletion(
      [
        { role: "system", content: ESTIMATE_SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
      "gpt-4o-mini",
      true
    );

    const parsed = JSON.parse(raw);
    const perRequestMinutes = Number(parsed.perRequestMinutes ?? 0);
    const assumption = String(parsed.assumption ?? "");

    if (!assumption || !Number.isFinite(perRequestMinutes) || perRequestMinutes <= 0) {
      return { ok: false, error: "The estimate could not be interpreted. Please try again." };
    }

    const savedHours = (perRequestMinutes * totalRequests) / 60;
    const note = `[Draft estimate] ${assumption} (${perRequestMinutes} min per request × ${totalRequests} requests over the last 30 days ≈ ${savedHours.toFixed(
      1
    )} hours — please review and adjust before saving)`;

    return { ok: true, note };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export async function updateImpact(projectId: string, impactNote: string, estimatedSavingsKrw: number | null) {
  const session = await auth();
  if (!session?.user) throw new Error("You must be signed in.");

  const supabase = supabaseAdmin();
  const { error } = await supabase
    .from("projects")
    .update({
      impact_note: impactNote || null,
      estimated_savings_krw: estimatedSavingsKrw,
      updated_at: new Date().toISOString(),
    })
    .eq("id", projectId);
  if (error) throw new Error(error.message);
  revalidatePath("/projects");
  revalidatePath("/admin");
}

export async function updateProjectOwner(
  projectId: string,
  ownerName: string,
  ownerEmail: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "You must be signed in." };
  if (!ownerName.trim() || !ownerEmail.trim()) return { ok: false, error: "Enter the owner name and email address." };

  const supabase = supabaseAdmin();
  const { error } = await supabase
    .from("projects")
    .update({ owner_name: ownerName.trim(), owner_email: ownerEmail.trim(), updated_at: new Date().toISOString() })
    .eq("id", projectId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/projects");
  revalidatePath("/admin");
  revalidatePath(`/projects/${projectId}`);
  return { ok: true };
}

export async function updateProjectLinks(
  projectId: string,
  links: ProjectLink[]
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "You must be signed in." };

  const cleanLinks = parseLinks(JSON.stringify(links));

  const supabase = supabaseAdmin();
  const { error } = await supabase
    .from("projects")
    .update({ links: cleanLinks, updated_at: new Date().toISOString() })
    .eq("id", projectId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  return { ok: true };
}

export async function updateProjectName(
  projectId: string,
  newName: string,
  reason: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "You must be signed in." };
  if (!newName.trim()) return { ok: false, error: "Enter a project name." };
  if (!reason.trim()) return { ok: false, error: "Enter a reason for the rename." };

  const supabase = supabaseAdmin();
  const { data: project, error: fetchError } = await supabase.from("projects").select("name").eq("id", projectId).single();
  if (fetchError || !project) return { ok: false, error: "Project not found." };

  const { error: updateError } = await supabase
    .from("projects")
    .update({ name: newName.trim(), updated_at: new Date().toISOString() })
    .eq("id", projectId);
  if (updateError) return { ok: false, error: updateError.message };

  const { error: logError } = await supabase.from("project_name_changes").insert({
    project_id: projectId,
    old_name: project.name,
    new_name: newName.trim(),
    reason: reason.trim(),
    changed_by: session.user.email ?? "unknown",
  });
  if (logError) return { ok: false, error: logError.message };

  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/admin/activity-log");
  return { ok: true };
}

const ADDITIONAL_SERVICE_COLUMN: Record<
  "Anthropic" | "OpenAI" | "Resend" | "Gemini",
  "wants_anthropic" | "wants_openai" | "wants_resend" | "wants_gemini"
> = {
  Anthropic: "wants_anthropic",
  OpenAI: "wants_openai",
  Resend: "wants_resend",
  Gemini: "wants_gemini",
};

export async function requestAdditionalService(
  projectId: string,
  service: "Anthropic" | "OpenAI" | "Resend" | "Gemini"
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "You must be signed in." };

  const supabase = supabaseAdmin();
  const { data: project, error: fetchError } = await supabase
    .from("projects")
    .select("name, team_id")
    .eq("id", projectId)
    .single();
  if (fetchError || !project) return { ok: false, error: "Project not found." };

  const { data: team } = await supabase.from("teams").select("name").eq("id", project.team_id).single();

  const column = ADDITIONAL_SERVICE_COLUMN[service];
  const { error: updateError } = await supabase
    .from("projects")
    .update({ [column]: true, updated_at: new Date().toISOString() })
    .eq("id", projectId);
  if (updateError) return { ok: false, error: updateError.message };

  try {
    await sendJandiMessage(
      `➕ Additional key requested\nProject: ${project.name}\nDivision: ${team?.name ?? "-"}\nRequested by: ${session.user.email}\n` +
        `Key requested: ${service}\n${PORTAL_URL}/admin/api-keys`,
      "#e0b754"
    );
  } catch {
  }
  await sendEmailSafe({
    to: getAdminNotifyEmails(),
    subject: `[Additional key request] "${project.name}" — ${service}`,
    html: `<div style="font-family:sans-serif;font-size:14px;color:#18181b;">
      <p>The project "${project.name}" (${team?.name ?? "-"}) has requested an additional ${service} key.</p>
      <p style="color:#71717a;font-size:13px;">Requested by: ${session.user.email}</p>
      ${emailButton(`${PORTAL_URL}/admin/api-keys`, "Go to API key management →")}
    </div>`,
  });

  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/admin/api-keys");
  return { ok: true };
}

export async function requestAdditionalOpenRouterKey(
  projectId: string,
  limitUsd: number | null
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "You must be signed in." };

  const supabase = supabaseAdmin();
  const { data: project, error: fetchError } = await supabase
    .from("projects")
    .select("name, team_id")
    .eq("id", projectId)
    .single();
  if (fetchError || !project) return { ok: false, error: "Project not found." };

  const { data: team } = await supabase.from("teams").select("name").eq("id", project.team_id).single();

  const { error: updateError } = await supabase
    .from("projects")
    .update({ wants_openrouter: true, requested_limit_usd: limitUsd, updated_at: new Date().toISOString() })
    .eq("id", projectId);
  if (updateError) return { ok: false, error: updateError.message };

  const limitText = limitUsd != null ? `$${limitUsd} monthly limit` : "no limit";
  try {
    await sendJandiMessage(
      `➕ Additional key requested\nProject: ${project.name}\nDivision: ${team?.name ?? "-"}\nRequested by: ${session.user.email}\n` +
        `Key requested: OpenRouter (${limitText})\n${PORTAL_URL}/admin/api-keys`,
      "#e0b754"
    );
  } catch {
  }
  await sendEmailSafe({
    to: getAdminNotifyEmails(),
    subject: `[Additional key request] "${project.name}" — OpenRouter`,
    html: `<div style="font-family:sans-serif;font-size:14px;color:#18181b;">
      <p>The project "${project.name}" (${team?.name ?? "-"}) has requested an additional OpenRouter key (${limitText}).</p>
      <p style="color:#71717a;font-size:13px;">Requested by: ${session.user.email}</p>
      ${emailButton(`${PORTAL_URL}/admin/api-keys`, "Go to API key management to issue it →")}
    </div>`,
  });

  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/admin/api-keys");
  return { ok: true };
}
