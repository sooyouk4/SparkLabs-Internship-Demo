// Helpers that read figures back out of the local fixtures.
//
// The simulated provider integrations use these so that the numbers a "sync"
// reports, the per-workspace breakdowns and the dashboard totals all agree with
// one another instead of drifting apart.

import { getTable } from "@/lib/demo-data/store";

function monthBounds(date = new Date()) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString();
  const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)).toISOString();
  return { start, end };
}

// Latest recorded month-to-date total for one provider label.
export function latestProviderCost(provider: string, range?: { start: string; end: string }): number {
  const { start, end } = range ?? monthBounds();
  let latestAt = "";
  let cost = 0;
  for (const row of getTable("usage_logs")) {
    if (row.provider !== provider) continue;
    const at = String(row.occurred_at ?? "");
    if (at < start || at >= end) continue;
    if (at >= latestAt) {
      latestAt = at;
      cost = Number(row.cost_usd ?? 0);
    }
  }
  return Number(cost.toFixed(2));
}

export function teamNameById(teamId: unknown): string {
  const team = getTable("teams").find((t) => t.id === teamId);
  return (team?.name as string) ?? "Unassigned";
}

// Month-to-date cost for every registered Anthropic workspace, keyed by the
// workspace identifier stored against the key.
export function anthropicWorkspaceCosts(range?: { start: string; end: string }): Map<string, number> {
  const out = new Map<string, number>();
  for (const key of getTable("api_keys")) {
    if (key.service !== "Anthropic" || !key.provider_hash || key.status === "revoked") continue;
    const provider = `Anthropic (${teamNameById(key.team_id)} Workspace)`;
    out.set(key.provider_hash as string, latestProviderCost(provider, range));
  }
  return out;
}

// The OpenAI account total split across the registered project keys, weighted
// by each project's approved limit so the shares stay stable.
export function openAiProjectCosts(range?: { start: string; end: string }): Map<string, number> {
  const total = latestProviderCost("OpenAI (Primary Account)", range);
  const keys = getTable("api_keys").filter(
    (k) => k.service === "OpenAI" && k.provider_hash && k.status === "active"
  );
  const weightTotal = keys.reduce((sum, k) => sum + Number(k.limit_usd ?? 50), 0) || 1;
  const out = new Map<string, number>();
  for (const key of keys) {
    const share = Number(key.limit_usd ?? 50) / weightTotal;
    out.set(key.provider_hash as string, Number((total * share).toFixed(2)));
  }
  return out;
}

// Month-to-date usage for one OpenRouter proxy key, derived from the account
// total and the key's share of the issued limits.
//
// A key that has never been copied out of the portal has never reached anyone
// who could call with it, so it reports no spend. That is what makes the stale
// key screen meaningful: keys issued and then forgotten surface as $0.
export function openRouterKeyUsage(hash: string): number {
  const keys = getTable("api_keys").filter((k) => k.service === "OpenRouter" && k.status === "active");
  const key = keys.find((k) => k.provider_hash === hash);
  if (!key) return 0;

  const everCopied = getTable("key_copy_log").some((c) => c.api_key_id === key.id);
  if (!everCopied) return 0;

  const used = keys.filter((k) => getTable("key_copy_log").some((c) => c.api_key_id === k.id));
  const weightTotal = used.reduce((sum, k) => sum + Number(k.limit_usd ?? 50), 0) || 1;
  const total = latestProviderCost("OpenRouter");
  return Number(((total * Number(key.limit_usd ?? 50)) / weightTotal).toFixed(2));
}

// A stable pseudo-random value in [0, 1) derived from a string, so simulated
// breakdowns look varied but never change between renders.
export function stableFraction(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10000) / 10000;
}

export { monthBounds };
