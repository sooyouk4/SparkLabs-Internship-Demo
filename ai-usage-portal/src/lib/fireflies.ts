// Meeting-notes workspace usage — local simulation.
//
// The provider exposes per-person minutes and transcript counts but no cost or
// seat figures, so those remain absent here too.

import { simulateLatency } from "@/lib/demo-latency";
import { stableFraction } from "@/lib/demo-data/derive";
import { DEMO_PEOPLE } from "@/lib/demo-data/seed";

export type FirefliesUserUsage = {
  userId: string;
  name: string;
  email: string;
  minutesConsumed: number;
  numTranscripts: number;
  isAdmin: boolean;
};

export async function fetchFirefliesUsers(apiKey?: string): Promise<FirefliesUserUsage[]> {
  void apiKey;
  await simulateLatency(420);

  return DEMO_PEOPLE.slice(6, 14).map((person, i) => {
    const seed = stableFraction(`fireflies:${person.email}`);
    return {
      userId: `ff-user-${String(i + 1).padStart(3, "0")}`,
      name: person.name,
      email: person.email,
      minutesConsumed: Math.round(120 + seed * 640),
      numTranscripts: Math.round(4 + seed * 26),
      isAdmin: person.lead,
    };
  });
}
