// Vercel billing and deployment activity — local simulation.

import { simulateLatency } from "@/lib/demo-latency";
import { latestProviderCost, stableFraction } from "@/lib/demo-data/derive";

export async function fetchVercelMonthCost(teamId?: string, apiKey?: string): Promise<number> {
  void teamId;
  void apiKey;
  await simulateLatency(320);
  return latestProviderCost("Vercel");
}

export type VercelDailyCost = { date: string; costUsd: number };

// This month's charges grouped by day, for the bar chart.
export async function fetchVercelDailyCosts(teamId?: string, apiKey?: string): Promise<VercelDailyCost[]> {
  void teamId;
  void apiKey;
  await simulateLatency(360);

  const total = latestProviderCost("Vercel");
  const now = new Date();
  const days = Math.max(1, now.getUTCDate());
  const out: VercelDailyCost[] = [];
  for (let day = 1; day <= days; day++) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day)).toISOString().slice(0, 10);
    const seed = stableFraction(`vercel:${date}`);
    out.push({ date, costUsd: Number(((total / days) * (0.7 + seed * 0.6)).toFixed(2)) });
  }
  return out;
}

export type VercelDeploymentDayCount = { date: string; count: number };

// Deployments per day over the last N days — "how often do we ship".
export async function fetchVercelDeploymentCounts(
  days = 30,
  teamId?: string,
  apiKey?: string
): Promise<VercelDeploymentDayCount[]> {
  void teamId;
  void apiKey;
  await simulateLatency(400);

  const out: VercelDeploymentDayCount[] = [];
  for (let back = days - 1; back >= 0; back--) {
    const d = new Date(Date.now() - back * 86_400_000);
    const date = d.toISOString().slice(0, 10);
    const weekday = d.getUTCDay();
    const seed = stableFraction(`deploy:${date}`);
    const count = weekday === 0 || weekday === 6 ? Math.round(seed * 3) : Math.round(2 + seed * 14);
    out.push({ date, count });
  }
  return out;
}
