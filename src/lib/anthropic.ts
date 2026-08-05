// Anthropic cost reporting — local simulation.
//
// In the original portal these functions called the Anthropic Admin API. Here
// they resolve from the local fixtures instead, keeping the same signatures,
// return shapes and error behaviour so every caller works unchanged.

import { simulateLatency } from "@/lib/demo-latency";
import {
  anthropicWorkspaceCosts,
  latestProviderCost,
  monthBounds,
  stableFraction,
  teamNameById,
} from "@/lib/demo-data/derive";
import { getTable } from "@/lib/demo-data/store";
import { DEMO_PEOPLE } from "@/lib/demo-data/seed";

// "2026-07" becomes the first instant of that month through the first instant
// of the next, matching the timestamp format the reports were built around.
export function monthRangeRfc3339(month: string): { startingAt: string; endingAt: string } {
  const toRfc3339 = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
  const [y, m] = month.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1));
  return { startingAt: toRfc3339(start), endingAt: toRfc3339(end) };
}

function rangeToBounds(range?: { startingAt: string; endingAt: string }) {
  if (!range) return monthBounds();
  return { start: range.startingAt, end: range.endingAt };
}

export async function fetchAnthropicMonthCost(
  apiKey?: string,
  range?: { startingAt: string; endingAt: string }
): Promise<number> {
  await simulateLatency(320);
  const bounds = rangeToBounds(range);
  // Each registered account maps to its own provider label in the usage log.
  const label = apiKey?.includes("promo") ? "Anthropic (Promotional Credits)" : "Anthropic (Core Platform Account)";
  return latestProviderCost(label, bounds);
}

export async function createAnthropicWorkspace(
  name: string,
  apiKey?: string
): Promise<{ workspaceId: string; name: string }> {
  void apiKey;
  await simulateLatency(520);
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24);
  return { workspaceId: `wrkspc_demo_${slug || "workspace"}`, name };
}

export type AnthropicWorkspace = { id: string; name: string; archived: boolean };

export async function listAnthropicWorkspaces(apiKey?: string): Promise<AnthropicWorkspace[]> {
  void apiKey;
  await simulateLatency(280);
  return getTable("api_keys")
    .filter((k) => k.service === "Anthropic" && k.provider_hash)
    .map((k) => ({
      id: k.provider_hash as string,
      name: String(k.label ?? "Workspace"),
      archived: k.status === "revoked",
    }));
}

export async function fetchAnthropicWorkspaceCosts(apiKey?: string): Promise<Map<string, number>> {
  void apiKey;
  await simulateLatency(340);
  return anthropicWorkspaceCosts();
}

export type AnthropicModelCost = { workspaceId: string; model: string; costUsd: number };

// Cost split by workspace and model. The account total is divided across the
// model mix using a stable per-workspace weighting.
const MODEL_MIX: [string, number][] = [
  ["claude-sonnet-4-5", 0.52],
  ["claude-opus-4-1", 0.29],
  ["claude-haiku-4-5", 0.19],
];

export async function fetchAnthropicCostByWorkspaceAndModel(
  apiKey?: string,
  range?: { startingAt: string; endingAt: string }
): Promise<AnthropicModelCost[]> {
  void apiKey;
  await simulateLatency(360);
  const costs = anthropicWorkspaceCosts(rangeToBounds(range));
  const out: AnthropicModelCost[] = [];
  for (const [workspaceId, total] of costs) {
    if (total <= 0) continue;
    // Tilt the mix slightly per workspace so the breakdown is not identical
    // everywhere, while keeping each workspace's total intact.
    const tilt = (stableFraction(workspaceId) - 0.5) * 0.16;
    const weights = MODEL_MIX.map(([model, share], i) => [model, share + (i === 0 ? tilt : -tilt / 2)] as const);
    const weightSum = weights.reduce((sum, [, w]) => sum + w, 0);
    for (const [model, weight] of weights) {
      out.push({ workspaceId, model, costUsd: Number(((total * weight) / weightSum).toFixed(2)) });
    }
  }
  return out;
}

export async function fetchAnthropicWorkspaceCostsMulti(apiKeys: (string | undefined)[]): Promise<Map<string, number>> {
  const keys = [...new Set(apiKeys.filter((k): k is string => Boolean(k)))];
  const maps = await Promise.all(keys.map((k) => fetchAnthropicWorkspaceCosts(k)));
  const merged = new Map<string, number>();
  for (const m of maps) {
    for (const [workspaceId, cost] of m) {
      // Keep the larger value rather than summing: a workspace belongs to a
      // single organisation, so querying the same one twice would double it.
      merged.set(workspaceId, Math.max(merged.get(workspaceId) ?? 0, cost));
    }
  }
  return merged;
}

export async function fetchAnthropicCostByWorkspaceAndModelMulti(
  apiKeys: (string | undefined)[],
  range?: { startingAt: string; endingAt: string }
): Promise<AnthropicModelCost[]> {
  const keys = [...new Set(apiKeys.filter((k): k is string => Boolean(k)))];
  const results = await Promise.all(keys.map((k) => fetchAnthropicCostByWorkspaceAndModel(k, range)));
  const merged = new Map<string, AnthropicModelCost>();
  for (const r of results.flat()) {
    const key = `${r.workspaceId}::${r.model}`;
    const prev = merged.get(key);
    if (!prev || r.costUsd > prev.costUsd) merged.set(key, r);
  }
  return [...merged.values()];
}

export type ClaudeCodeAnalyticsRecord = {
  date: string; // YYYY-MM-DD
  actor: string; // email address, or the API key name for key-authenticated use
  numSessions: number;
  linesAdded: number;
  linesRemoved: number;
  commits: number;
  pullRequests: number;
  modelBreakdown: { model: string; inputTokens: number; outputTokens: number; costUsd: number }[];
};

// Per-person daily Claude Code activity for one day. The scheduled job asks for
// yesterday, so the values are generated deterministically from the date.
export async function fetchClaudeCodeAnalyticsForDay(
  date: string,
  apiKey?: string
): Promise<ClaudeCodeAnalyticsRecord[]> {
  void apiKey;
  await simulateLatency(300);

  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (weekday === 0 || weekday === 6) return [];

  return DEMO_PEOPLE.slice(0, 8)
    .filter((person) => stableFraction(`${date}:${person.email}`) > 0.28)
    .map((person) => {
      const seed = stableFraction(`${date}:${person.email}:activity`);
      const inputTokens = Math.round(40_000 + seed * 260_000);
      const outputTokens = Math.round(inputTokens * 0.3);
      return {
        date,
        actor: person.email,
        numSessions: Math.round(1 + seed * 7),
        linesAdded: Math.round(60 + seed * 900),
        linesRemoved: Math.round(20 + seed * 380),
        commits: Math.round(seed * 6),
        pullRequests: Math.round(seed * 3),
        modelBreakdown: [
          {
            model: seed > 0.5 ? "claude-sonnet-4-5" : "claude-haiku-4-5",
            inputTokens,
            outputTokens,
            costUsd: Number((inputTokens / 1_000_000 * 3 + outputTokens / 1_000_000 * 15).toFixed(4)),
          },
        ],
      };
    });
}

export { teamNameById };
