/**
 * Per-company keywords for the matching screen.
 *
 * A workspace that has never touched its keyword list has no stored list. It is
 * still being screened against its sector preset's seed keywords, so matching
 * has to use the same seeds — otherwise a company drops out of the candidate
 * pool for the sole reason that nobody edited its settings, which is the state
 * most of them are in.
 */

import { loadKeywordsByTenant, listTenants } from "@/lib/store";
import { getPreset } from "@/lib/presets";
import type { Keyword } from "@/lib/keywords";

export async function listKeywordsByTenantOrPreset(): Promise<Map<string, Keyword[]>> {
  const [saved, tenants] = await Promise.all([loadKeywordsByTenant(), listTenants()]);

  const out = new Map<string, Keyword[]>();
  for (const t of tenants) {
    const own = saved.get(t.id);
    out.set(t.id, own && own.length > 0 ? own : getPreset(t.preset).keywords);
  }
  return out;
}
