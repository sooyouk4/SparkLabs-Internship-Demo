// OpenRouter proxy keys and activity — local simulation.
//
// Key provisioning, revocation, usage lookups and the model catalogue all
// resolve locally. Issuing a key produces a clearly fictional masked value; no
// real credential is ever created, stored or transmitted.

import { simulateLatency } from "@/lib/demo-latency";
import { latestProviderCost, openRouterKeyUsage, stableFraction } from "@/lib/demo-data/derive";
import { getTable } from "@/lib/demo-data/store";

export type OpenRouterKeyInfo = {
  label: string;
  usage: number; // cumulative spend in USD
  limit: number | null;
  isFreeTier: boolean;
};

export async function fetchOpenRouterKeyInfo(): Promise<OpenRouterKeyInfo> {
  await simulateLatency(300);
  return {
    label: "Demo account key",
    usage: latestProviderCost("OpenRouter"),
    limit: 2_000,
    isFreeTier: false,
  };
}

export async function createOpenRouterProxyKey(name: string, limitUsd?: number) {
  void limitUsd;
  await simulateLatency(560);
  const seed = Math.floor(stableFraction(`${name}:${Date.now()}`) * 9000 + 1000);
  return { hash: `demo-or-${seed}`, fullKey: `demo-key-0000000000000000${seed}` };
}

export async function revokeOpenRouterProxyKey(hash: string) {
  void hash;
  await simulateLatency(380);
}

export async function getOpenRouterProxyKeyUsage(hash: string) {
  await simulateLatency(240);
  const key = getTable("api_keys").find((k) => k.provider_hash === hash);
  return {
    usage: openRouterKeyUsage(hash),
    limit: key?.limit_usd != null ? Number(key.limit_usd) : null,
    disabled: key?.status === "revoked",
  };
}

export function maskOpenRouterKey(fullKey: string) {
  const tail = fullKey.slice(-4);
  return `demo-key-••••••••••••${tail}`;
}

// tokens = prompt + completion. Reasoning tokens are already counted inside
// completion tokens, so adding them again would inflate reasoning models only.
export type ModelActivity = { model: string; provider: string; usage: number; requests: number; tokens: number };
type RawActivityRow = {
  date: string;
  model: string;
  provider_name?: string;
  usage?: number;
  requests?: number;
  prompt_tokens?: number;
  completion_tokens?: number;
};

function rowTokens(row: RawActivityRow): number {
  return Number(row.prompt_tokens ?? 0) + Number(row.completion_tokens ?? 0);
}

const ACTIVITY_MODELS: [string, string, number][] = [
  ["anthropic/claude-sonnet-4.5", "Anthropic", 0.44],
  ["openai/gpt-4o-mini", "OpenAI", 0.26],
  ["google/gemini-2.5-flash", "Google", 0.18],
  ["anthropic/claude-haiku-4.5", "Anthropic", 0.12],
];

// Daily activity rows for one proxy key, generated deterministically from the
// key's month-to-date usage so charts and totals stay consistent with the
// dashboard.
export async function fetchKeyActivityRaw(hash: string): Promise<RawActivityRow[]> {
  await simulateLatency(300);
  const total = openRouterKeyUsage(hash);
  if (total <= 0) return [];

  const now = new Date();
  const days = Math.max(1, now.getUTCDate());
  const rows: RawActivityRow[] = [];
  for (let day = 1; day <= days; day++) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day)).toISOString().slice(0, 10);
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const dayWeight = weekday === 0 || weekday === 6 ? 0.25 : 1;
    for (const [model, provider, share] of ACTIVITY_MODELS) {
      const seed = stableFraction(`${hash}:${date}:${model}`);
      const usage = (total / days) * share * dayWeight * (0.7 + seed * 0.6);
      const promptTokens = Math.round(usage * 320_000);
      rows.push({
        date,
        model,
        provider_name: provider,
        usage: Number(usage.toFixed(4)),
        requests: Math.round(usage * 42) + 1,
        prompt_tokens: promptTokens,
        completion_tokens: Math.round(promptTokens * 0.27),
      });
    }
  }
  return rows;
}

// Collapses the per-date response into per-model totals.
export async function fetchKeyActivity(hash: string): Promise<ModelActivity[]> {
  const rows = await fetchKeyActivityRaw(hash);
  const byModel = new Map<string, ModelActivity>();
  for (const row of rows) {
    const key = row.model;
    const cur = byModel.get(key) ?? {
      model: row.model,
      provider: row.provider_name ?? "-",
      usage: 0,
      requests: 0,
      tokens: 0,
    };
    cur.usage += Number(row.usage ?? 0);
    cur.requests += Number(row.requests ?? 0);
    cur.tokens += rowTokens(row);
    byModel.set(key, cur);
  }
  return [...byModel.values()].sort((a, b) => b.usage - a.usage);
}

export function aggregateActivityByDate(rows: RawActivityRow[]): { date: string; usage: number }[] {
  const byDate = new Map<string, number>();
  for (const row of rows) {
    byDate.set(row.date, (byDate.get(row.date) ?? 0) + Number(row.usage ?? 0));
  }
  return [...byDate.entries()].map(([date, usage]) => ({ date, usage })).sort((a, b) => a.date.localeCompare(b.date));
}

// Credit left on the account: topped-up amount minus spend.
export async function fetchOpenRouterRemainingCredits(): Promise<number> {
  await simulateLatency(260);
  return Number((2_000 - latestProviderCost("OpenRouter")).toFixed(2));
}

export type ModelPrice = { id: string; promptPer1m: number; completionPer1m: number; contextLength: number };

// A fixed catalogue of representative models and their published rates, used
// when the assistant is asked to compare options on price.
const MODEL_CATALOG: ModelPrice[] = [
  { id: "anthropic/claude-opus-4.1", promptPer1m: 15, completionPer1m: 75, contextLength: 200_000 },
  { id: "anthropic/claude-sonnet-4.5", promptPer1m: 3, completionPer1m: 15, contextLength: 200_000 },
  { id: "anthropic/claude-haiku-4.5", promptPer1m: 1, completionPer1m: 5, contextLength: 200_000 },
  { id: "openai/gpt-4o", promptPer1m: 2.5, completionPer1m: 10, contextLength: 128_000 },
  { id: "openai/gpt-4o-mini", promptPer1m: 0.15, completionPer1m: 0.6, contextLength: 128_000 },
  { id: "google/gemini-2.5-flash", promptPer1m: 0.3, completionPer1m: 2.5, contextLength: 1_000_000 },
  { id: "google/gemini-2.5-pro", promptPer1m: 1.25, completionPer1m: 10, contextLength: 2_000_000 },
  { id: "meta-llama/llama-3.3-70b-instruct", promptPer1m: 0.12, completionPer1m: 0.3, contextLength: 131_072 },
  { id: "mistralai/mistral-large", promptPer1m: 2, completionPer1m: 6, contextLength: 128_000 },
];

export async function fetchOpenRouterModelCatalog(): Promise<ModelPrice[]> {
  await simulateLatency(200);
  return MODEL_CATALOG;
}

export type OpenRouterProviderPrefs = {
  // "deny" routes away from providers that retain prompts for training.
  data_collection?: "allow" | "deny";
  only?: string[];
  ignore?: string[];
  allow_fallbacks?: boolean;
};

// Chat completion entry point. This build performs no model call — report and
// assistant text come from local fixtures — but the signature is preserved so
// the callers that reference it stay intact.
export async function openRouterChatCompletion(
  messages: { role: "system" | "user" | "assistant"; content: string }[],
  model: string,
  jsonMode = false,
  provider?: OpenRouterProviderPrefs
) {
  void messages;
  void provider;
  await simulateLatency(300);
  return { content: jsonMode ? "{}" : "", provider: model.split("/")[0] ?? null };
}
