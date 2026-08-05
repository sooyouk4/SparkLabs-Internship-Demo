// OpenAI cost and usage reporting — local simulation.
//
// Mirrors the shape of the original Organization Costs and Usage integrations,
// resolving from the local fixtures instead of a network service.

import { simulateLatency } from "@/lib/demo-latency";
import { latestProviderCost, openAiProjectCosts, stableFraction } from "@/lib/demo-data/derive";
import { getTable } from "@/lib/demo-data/store";

export function monthRangeUnix(month: string): { start: number; end: number } {
  const [y, m] = month.split("-").map(Number);
  return {
    start: Math.floor(Date.UTC(y, m - 1, 1) / 1000),
    end: Math.floor(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1) / 1000),
  };
}

function rangeToBounds(range?: { start: number; end: number }) {
  if (!range) return undefined;
  return { start: new Date(range.start * 1000).toISOString(), end: new Date(range.end * 1000).toISOString() };
}

export async function fetchOpenAIMonthCost(apiKey?: string, range?: { start: number; end: number }): Promise<number> {
  void apiKey;
  await simulateLatency(320);
  return latestProviderCost("OpenAI (Primary Account)", rangeToBounds(range));
}

export async function createOpenAIProject(name: string, apiKey?: string): Promise<{ projectId: string; name: string }> {
  void apiKey;
  await simulateLatency(520);
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24);
  return { projectId: `proj_demo_${slug || "project"}`, name };
}

export type OpenAIProjectInfo = { id: string; name: string; archived: boolean };

export async function listOpenAIProjects(apiKey?: string): Promise<OpenAIProjectInfo[]> {
  void apiKey;
  await simulateLatency(280);
  return getTable("api_keys")
    .filter((k) => k.service === "OpenAI" && k.provider_hash)
    .map((k) => ({
      id: k.provider_hash as string,
      name: String(k.label ?? "Project"),
      archived: k.status === "revoked",
    }));
}

export type OpenAIModelCost = { projectId: string; model: string; costUsd: number };

const MODEL_MIX: [string, number][] = [
  ["gpt-4o-2024-08-06", 0.46],
  ["gpt-4o-mini-2024-07-18", 0.31],
  ["o3-mini-2025-01-31", 0.15],
  ["text-embedding-3-small", 0.08],
];

export async function fetchOpenAICostByProjectAndModel(apiKey?: string): Promise<OpenAIModelCost[]> {
  void apiKey;
  await simulateLatency(360);
  const out: OpenAIModelCost[] = [];
  for (const [projectId, total] of openAiProjectCosts()) {
    if (total <= 0) continue;
    const tilt = (stableFraction(projectId) - 0.5) * 0.14;
    const weights = MODEL_MIX.map(([model, share], i) => [model, share + (i === 0 ? tilt : -tilt / 3)] as const);
    const weightSum = weights.reduce((sum, [, w]) => sum + w, 0);
    for (const [model, weight] of weights) {
      out.push({ projectId, model, costUsd: Number(((total * weight) / weightSum).toFixed(2)) });
    }
  }
  return out;
}

// Billed line items arrive as "<model>, <charge kind>", so the model name is
// everything before the comma — provided the tail really is a charge kind.
const COST_KIND = /^(input|output|cached input|input cached|training|web search|tokens?)/i;

export function modelFromLineItem(lineItem: string): string | null {
  const comma = lineItem.indexOf(",");
  if (comma < 0) return null;
  const model = lineItem.slice(0, comma).trim();
  const kind = lineItem.slice(comma + 1).trim();
  if (!model || !COST_KIND.test(kind)) return null;
  return model;
}

export type OpenAIModelTokenUsage = { projectId: string; model: string; inputTokens: number; outputTokens: number };

// The cost endpoint cannot group by model, so token-level detail comes from a
// separate usage endpoint — which reports tokens rather than money. Results are
// grouped by project so callers can filter down to the projects they track.
export async function fetchOpenAIModelTokenUsage(apiKey?: string): Promise<OpenAIModelTokenUsage[]> {
  void apiKey;
  await simulateLatency(340);
  const out: OpenAIModelTokenUsage[] = [];
  for (const [projectId, total] of openAiProjectCosts()) {
    if (total <= 0) continue;
    for (const [model, share] of MODEL_MIX) {
      const seed = stableFraction(`${projectId}:${model}`);
      const inputTokens = Math.round(total * share * (180_000 + seed * 90_000));
      out.push({ projectId, model, inputTokens, outputTokens: Math.round(inputTokens * 0.24) });
    }
  }
  return out;
}

// The portal assistant used to reach a hosted model through here. In this build
// it answers from the local fixtures instead; the entry point is kept so that
// callers referencing it continue to compile and behave predictably.
export async function openAiChatCompletion(
  messages: { role: "system" | "user" | "assistant"; content: string }[],
  model = "gpt-4o-mini",
  jsonMode = false
): Promise<string> {
  void messages;
  void model;
  await simulateLatency(280);
  return jsonMode ? "{}" : "";
}
