// Platform activity metrics — local simulation.
//
// The original portal read request counts from the hosting platform's
// management API, which reports activity rather than cost. The same shape is
// produced here from the local fixtures.

import { simulateLatency } from "@/lib/demo-latency";
import { stableFraction } from "@/lib/demo-data/derive";

export type SupabaseUsageDay = {
  timestamp: string;
  totalAuthRequests: number;
  totalRealtimeRequests: number;
  totalRestRequests: number;
  totalStorageRequests: number;
};

export type SupabaseUsageInterval = "15min" | "30min" | "1hr" | "3hr" | "1day" | "3day" | "7day";

// Request counts per service (auth, realtime, REST, storage), bucketed.
export async function fetchSupabaseApiCountsByDay(
  projectRef?: string,
  interval: SupabaseUsageInterval = "1day",
  apiKey?: string
): Promise<SupabaseUsageDay[]> {
  void projectRef;
  void apiKey;
  await simulateLatency(380);

  const buckets = interval === "1day" ? 30 : interval === "3day" ? 10 : interval === "7day" ? 8 : 48;
  const stepMs = interval === "1day" ? 86_400_000 : interval === "3day" ? 3 * 86_400_000 : interval === "7day" ? 7 * 86_400_000 : 3_600_000;

  const out: SupabaseUsageDay[] = [];
  for (let back = buckets - 1; back >= 0; back--) {
    const at = new Date(Date.now() - back * stepMs);
    const seed = stableFraction(`platform:${at.toISOString()}`);
    const weekday = at.getUTCDay();
    const weight = weekday === 0 || weekday === 6 ? 0.35 : 1;
    out.push({
      timestamp: at.toISOString(),
      totalAuthRequests: Math.round((1_800 + seed * 2_600) * weight),
      totalRealtimeRequests: Math.round((640 + seed * 1_400) * weight),
      totalRestRequests: Math.round((9_400 + seed * 14_000) * weight),
      totalStorageRequests: Math.round((320 + seed * 900) * weight),
    });
  }
  return out;
}

export async function fetchSupabaseApiRequestTotal(projectRef?: string, apiKey?: string): Promise<number> {
  const days = await fetchSupabaseApiCountsByDay(projectRef, "1day", apiKey);
  return days.reduce(
    (sum, d) => sum + d.totalAuthRequests + d.totalRealtimeRequests + d.totalRestRequests + d.totalStorageRequests,
    0
  );
}
