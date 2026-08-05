import { CLAUDE_UPLOAD_PROVIDER } from "@/lib/claude-usage-constants";

const ADDITIVE_PROVIDERS = new Set<string>([CLAUDE_UPLOAD_PROVIDER]);

const TOKEN_ONLY_PROVIDERS = new Set<string>([CLAUDE_UPLOAD_PROVIDER]);

export type UsageLogRow = {
  provider: string;
  cost_usd: number | string | null;
  occurred_at: string;
};

export type ProviderTotal = {
  provider: string;
  costUsd: number;
  rowCount: number;
  hasCost: boolean;
};

export function providerTotalsInRange(rows: UsageLogRow[], start: Date, end: Date): Map<string, ProviderTotal> {
  const startIso = start.toISOString();
  const endIso = end.toISOString();

  const cumulativeLatest = new Map<string, { cost: number; occurredAt: string }>();
  const out = new Map<string, ProviderTotal>();

  function bump(provider: string, cost: number | null) {
    const cur = out.get(provider) ?? { provider, costUsd: 0, rowCount: 0, hasCost: false };
    cur.rowCount += 1;
    if (cost !== null) cur.hasCost = true;
    out.set(provider, cur);
  }

  for (const row of rows) {
    if (row.occurred_at < startIso || row.occurred_at >= endIso) continue;
    const cost = row.cost_usd === null || row.cost_usd === undefined ? null : Number(row.cost_usd);
    bump(row.provider, Number.isFinite(cost as number) ? cost : null);

    if (ADDITIVE_PROVIDERS.has(row.provider)) {
      const cur = out.get(row.provider)!;
      cur.costUsd += cost ?? 0;
    } else {
      const prev = cumulativeLatest.get(row.provider);
      if (!prev || row.occurred_at > prev.occurredAt) {
        cumulativeLatest.set(row.provider, { cost: cost ?? 0, occurredAt: row.occurred_at });
      }
    }
  }

  for (const [provider, v] of cumulativeLatest) {
    const cur = out.get(provider)!;
    cur.costUsd = v.cost;
  }

  return out;
}

export const FREE_COST_PROVIDERS = new Set(["Anthropic (Promotional Credits)"]);

export function paidTotal(totals: Map<string, ProviderTotal>): number {
  let sum = 0;
  for (const [provider, v] of totals) {
    if (FREE_COST_PROVIDERS.has(provider) || TOKEN_ONLY_PROVIDERS.has(provider)) continue;
    sum += v.costUsd;
  }
  return sum;
}

export function providersMissingCost(totals: Map<string, ProviderTotal>): string[] {
  return [...totals.values()]
    .filter(
      (v) =>
        v.rowCount > 0 &&
        !v.hasCost &&
        !FREE_COST_PROVIDERS.has(v.provider) &&
        !TOKEN_ONLY_PROVIDERS.has(v.provider)
    )
    .map((v) => v.provider)
    .sort();
}
