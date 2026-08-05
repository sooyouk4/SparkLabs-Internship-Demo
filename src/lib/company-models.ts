import { supabaseAdmin } from "@/lib/supabase";
import { fetchKeyActivity } from "@/lib/openrouter";
import { fetchAnthropicCostByWorkspaceAndModelMulti } from "@/lib/anthropic";
import { getAllAnthropicAdminCostKeys } from "@/lib/provider-accounts";
import { fetchOpenAICostByProjectAndModel, modelFromLineItem } from "@/lib/openai";
import { getAdminCostKey } from "@/lib/provider-accounts";

export type CompanyModelUsage = {
  costByPlatform: { label: string; value: number }[];
  openAiUnavailable: boolean;
};

const PLATFORM_BY_PREFIX: [RegExp, string][] = [
  [/^anthropic\//, "Anthropic"],
  [/^openai\//, "OpenAI"],
  [/^google\//, "Google"],
  [/^deepseek\//, "DeepSeek"],
  [/^meta-llama\//, "Meta"],
  [/^mistralai\//, "Mistral"],
  [/^qwen\//, "Qwen"],
  [/^x-ai\//, "xAI"],
  [/^claude/, "Anthropic"],
  [/^(gpt|o[134]-|text-embedding|dall-e|whisper|tts-)/i, "OpenAI"],
  [/^gemini/i, "Google"],
];

export function platformOf(model: string): string {
  for (const [pattern, platform] of PLATFORM_BY_PREFIX) {
    if (pattern.test(model)) return platform;
  }
  const slash = model.indexOf("/");
  if (slash > 0) return model.slice(0, slash);
  return "Other";
}

export async function getCompanyModelUsage(): Promise<CompanyModelUsage> {
  const supabase = supabaseAdmin();
  const [{ data: proxyKeys }, { data: anthropicKeys }] = await Promise.all([
    supabase.from("api_keys").select("provider_hash").eq("service", "OpenRouter").eq("status", "active"),
    supabase
      .from("api_keys")
      .select("provider_hash")
      .eq("service", "Anthropic")
      .neq("status", "revoked")
      .not("provider_hash", "is", null),
  ]);

  const costTotals = new Map<string, number>();

  await Promise.all(
    (proxyKeys ?? []).map(async (k) => {
      if (!k.provider_hash) return;
      try {
        for (const a of await fetchKeyActivity(k.provider_hash)) {
          if (a.usage > 0) costTotals.set(a.model, (costTotals.get(a.model) ?? 0) + a.usage);
        }
      } catch {
      }
    })
  );

  const trackedWorkspaces = new Set((anthropicKeys ?? []).map((k) => k.provider_hash as string));
  if (trackedWorkspaces.size > 0) {
    try {
      const adminKeys = await getAllAnthropicAdminCostKeys();
      if (adminKeys.length > 0) {
        for (const r of await fetchAnthropicCostByWorkspaceAndModelMulti(adminKeys)) {
          if (r.costUsd <= 0 || !trackedWorkspaces.has(r.workspaceId)) continue;
          costTotals.set(r.model, (costTotals.get(r.model) ?? 0) + r.costUsd);
        }
      }
    } catch {
    }
  }

  let openAiUnavailable = false;
  const openaiAdminKey = await getAdminCostKey("openai");
  if (openaiAdminKey) {
    try {
      for (const r of await fetchOpenAICostByProjectAndModel(openaiAdminKey)) {
        if (r.costUsd <= 0) continue;
        const model = modelFromLineItem(r.model) ?? r.model;
        costTotals.set(model, (costTotals.get(model) ?? 0) + r.costUsd);
      }
    } catch {
      openAiUnavailable = true;
    }
  }

  const toSorted = (m: Map<string, number>) =>
    [...m.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);

  const byPlatform = new Map<string, number>();
  for (const [model, usd] of costTotals) {
    const platform = platformOf(model);
    byPlatform.set(platform, (byPlatform.get(platform) ?? 0) + usd);
  }

  return { costByPlatform: toSorted(byPlatform), openAiUnavailable };
}
