import { notFound } from "next/navigation";
import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase";
import { fetchKeyActivity } from "@/lib/openrouter";
import ProjectDetail, { type ProjectDetailData } from "@/components/project-detail";

export const dynamic = "force-dynamic";

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = supabaseAdmin();

  const { data: project } = await supabase
    .from("projects")
    .select(
      "id, team_id, name, url, links, owner_name, owner_email, description, impact_note, estimated_savings_krw, wants_openrouter, wants_anthropic, wants_openai, wants_resend, wants_gemini"
    )
    .eq("id", id)
    .single();

  if (!project) notFound();

  const [{ data: team }, { data: siblingProjects }, { data: proxyKeys }, { data: subUsageLogs }, { data: subs }, { data: directKeys }] =
    await Promise.all([
      supabase.from("teams").select("id, name").eq("id", project.team_id).single(),
      supabase.from("projects").select("id").eq("team_id", project.team_id),
      supabase
        .from("api_keys")
        .select("project_id, provider_hash, is_emergency, emergency_reason, emergency_requested_at, created_by, created_on")
        .eq("service", "OpenRouter")
        .eq("status", "active")
        .eq("team_id", project.team_id),
      supabase
        .from("subscription_usage_log")
        .select("project_id, subscription_id, used_by, purpose, used_at")
        .eq("project_id", id),
      supabase.from("subscriptions").select("id, name, team_id"),
      supabase
        .from("api_keys")
        .select("service")
        .eq("project_id", id)
        .eq("status", "active")
        .in("service", ["Anthropic", "OpenAI", "Resend", "Gemini"]),
    ]);

  const siblingProjectIds = (siblingProjects ?? []).map((p) => p.id);
  const { data: copyLogs } = await supabase
    .from("key_copy_log")
    .select("project_id, copied_by, purpose, copied_at")
    .in("project_id", siblingProjectIds.length > 0 ? siblingProjectIds : [id]);

  const subscriptionNameById = new Map((subs ?? []).map((s) => [s.id, s.name]));

  const ownKey = (proxyKeys ?? []).find((k) => k.project_id === id);
  const teamWideKeys = (proxyKeys ?? []).filter((k) => !k.project_id);

  let modelEstimate: ProjectDetailData["modelEstimate"] = [];
  let allocationBasis: ProjectDetailData["allocationBasis"] = "full";

  if (ownKey?.provider_hash) {
    try {
      const activity = await fetchKeyActivity(ownKey.provider_hash);
      modelEstimate = activity
        .filter((a) => a.usage > 0 || a.requests > 0)
        .map((a) => ({ model: a.model, provider: a.provider, usageUsd: a.usage, requests: a.requests }));
    } catch {
    }
    allocationBasis = "measured";
  } else if (teamWideKeys.length > 0) {
    let teamActivity: { model: string; provider: string; usage: number; requests: number }[] = [];
    for (const key of teamWideKeys) {
      if (!key.provider_hash) continue;
      try {
        teamActivity = [...teamActivity, ...(await fetchKeyActivity(key.provider_hash))];
      } catch {
      }
    }

    const projectsNeedingEstimate = (siblingProjects ?? [])
      .map((p) => p.id)
      .filter((pid) => !(proxyKeys ?? []).some((k) => k.project_id === pid));

    const copyCountByProject = new Map<string, number>();
    for (const log of copyLogs ?? []) {
      copyCountByProject.set(log.project_id, (copyCountByProject.get(log.project_id) ?? 0) + 1);
    }
    const totalWeight = projectsNeedingEstimate.reduce((sum, pid) => sum + (copyCountByProject.get(pid) ?? 0), 0);
    const thisWeight = copyCountByProject.get(id) ?? 0;
    const share = totalWeight > 0 ? thisWeight / totalWeight : 1 / (projectsNeedingEstimate.length || 1);

    modelEstimate = teamActivity
      .filter((a) => a.usage > 0 || a.requests > 0)
      .map((a) => ({
        model: a.model,
        provider: a.provider,
        usageUsd: a.usage * share,
        requests: Math.round(a.requests * share),
      }))
      .filter((a) => a.usageUsd > 0 || a.requests > 0);
    allocationBasis = totalWeight > 0 ? "copy_count" : projectsNeedingEstimate.length > 1 ? "even_split" : "full";
  }

  const usageLog: ProjectDetailData["usageLog"] = [
    ...(copyLogs ?? [])
      .filter((l) => l.project_id === id)
      .map((l) => ({
        source: "API Keys" as const,
        itemLabel: "OpenRouter proxy key",
        copiedBy: l.copied_by ?? "-",
        purpose: l.purpose,
        copiedAt: l.copied_at,
      })),
    ...(subUsageLogs ?? []).map((l) => ({
      source: "Subscriptions" as const,
      itemLabel: subscriptionNameById.get(l.subscription_id) ?? "Subscription",
      copiedBy: l.used_by ?? "-",
      purpose: l.purpose,
      copiedAt: l.used_at,
    })),
    ...(ownKey?.is_emergency
      ? [
          {
            source: "API Keys" as const,
            itemLabel: "OpenRouter proxy key (emergency issue)",
            copiedBy: ownKey.created_by ?? "-",
            purpose: ownKey.emergency_reason,
            copiedAt: ownKey.emergency_requested_at ?? `${ownKey.created_on}T00:00:00Z`,
          },
        ]
      : []),
  ].sort((a, b) => b.copiedAt.localeCompare(a.copiedAt));

  const data: ProjectDetailData = {
    id: project.id,
    teamName: team?.name ?? "-",
    name: project.name,
    links:
      Array.isArray(project.links) && project.links.length > 0
        ? project.links
        : project.url
          ? [{ type: "website", url: project.url }]
          : [],
    ownerName: project.owner_name,
    ownerEmail: project.owner_email,
    description: project.description,
    impactNote: project.impact_note,
    estimatedSavingsKrw: project.estimated_savings_krw != null ? Number(project.estimated_savings_krw) : null,
    usageLog,
    modelEstimate,
    allocationBasis,
    teamSubscriptions: (subs ?? []).filter((s) => s.team_id === project.team_id).map((s) => ({ id: s.id, name: s.name })),
    hasActiveOpenrouter: Boolean(ownKey),
    hasActiveAnthropic: (directKeys ?? []).some((k) => k.service === "Anthropic"),
    hasActiveOpenai: (directKeys ?? []).some((k) => k.service === "OpenAI"),
    hasActiveResend: (directKeys ?? []).some((k) => k.service === "Resend"),
    hasActiveGemini: (directKeys ?? []).some((k) => k.service === "Gemini"),
  };

  return (
    <div className="flex flex-col gap-4">
      <Link href="/projects/all" className="text-xs text-[var(--text-faint)] underline w-fit">
        ← Back to projects
      </Link>
      <ProjectDetail project={data} />
    </div>
  );
}
