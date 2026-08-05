// Google Cloud billing export — local simulation.
//
// The original portal queried a BigQuery billing-export dataset, because there
// is no per-project cost API. Here the same shapes are produced from the local
// fixtures: the Gemini month total is split across the registered project keys.

import { simulateLatency } from "@/lib/demo-latency";
import { latestProviderCost, stableFraction } from "@/lib/demo-data/derive";
import { getTable } from "@/lib/demo-data/store";

const BQ_PROJECT = "demo-billing-export";
const BQ_DATASET = "gemini_usage_report";
const TABLE_ID = "gcp_billing_export_v1_DEMO00_000000_000000";

function geminiProjectKeys() {
  return getTable("api_keys").filter((k) => k.service === "Gemini" && k.provider_hash && k.status !== "revoked");
}

function splitAcrossProjects(total: number): { projectId: string; costUsd: number }[] {
  const keys = geminiProjectKeys();
  if (keys.length === 0) return [];
  const weights = keys.map((k) => 0.5 + stableFraction(String(k.provider_hash)));
  const weightSum = weights.reduce((sum, w) => sum + w, 0);
  return keys.map((k, i) => ({
    projectId: String(k.provider_hash),
    costUsd: Number(((total * weights[i]) / weightSum).toFixed(2)),
  }));
}

export async function fetchGcpCostByProjectThisMonth(): Promise<{ projectId: string; costUsd: number }[]> {
  await simulateLatency(480);
  return splitAcrossProjects(latestProviderCost("Gemini (GCP)"));
}

export function billingAccountFromTableId(tableId: string): string | null {
  const m = tableId.match(/^gcp_billing_export_(?:resource_)?v1_(.+)$/);
  return m ? m[1].replace(/_/g, "-") : null;
}

export async function fetchGcpBillingDiagnostics(): Promise<{
  tableId: string;
  billingAccountId: string | null;
  bqProject: string;
  bqDataset: string;
  thisMonth: { projectId: string; costUsd: number }[];
  lastMonth: { projectId: string; costUsd: number }[];
  latestUsageTime: string | null;
  currency: string | null;
  unconvertibleRows: number;
}> {
  await simulateLatency(560);
  const now = new Date();
  const prevStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString();
  const prevEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

  return {
    tableId: TABLE_ID,
    billingAccountId: billingAccountFromTableId(TABLE_ID),
    bqProject: BQ_PROJECT,
    bqDataset: BQ_DATASET,
    thisMonth: splitAcrossProjects(latestProviderCost("Gemini (GCP)")),
    lastMonth: splitAcrossProjects(latestProviderCost("Gemini (GCP)", { start: prevStart, end: prevEnd })),
    latestUsageTime: new Date().toISOString(),
    currency: "USD",
    unconvertibleRows: 0,
  };
}

const SKUS = [
  ["Gemini Flash Input Tokens", 0.42],
  ["Gemini Flash Output Tokens", 0.28],
  ["Gemini Pro Input Tokens", 0.19],
  ["Gemini Pro Output Tokens", 0.11],
] as const;

export async function fetchGcpCostByProjectAndSkuThisMonth(): Promise<
  { projectId: string; sku: string; costUsd: number }[]
> {
  await simulateLatency(520);
  const out: { projectId: string; sku: string; costUsd: number }[] = [];
  for (const { projectId, costUsd } of splitAcrossProjects(latestProviderCost("Gemini (GCP)"))) {
    for (const [sku, share] of SKUS) {
      out.push({ projectId, sku, costUsd: Number((costUsd * share).toFixed(2)) });
    }
  }
  return out;
}
