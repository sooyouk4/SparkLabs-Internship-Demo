import fs from "node:fs";
import path from "node:path";
import type { TenantScoring } from "@/lib/tenant-scoring";
import { buildCriteria, getPreset } from "@/lib/presets";

/**
 * Pick the two documents screening actually reads — the rubric and the company
 * profile.
 *
 * They belong to the workspace, because scope and track record differ per
 * company and one shared file cannot serve both.
 *
 * **The file fallback is only allowed for the operating workspace.** Skipping
 * that rule causes a silent failure: screening a portfolio company that has not
 * filled in its profile would read the operator's file instead, and score *its*
 * track record against *our* engagements. The number looks fine and nothing
 * records that it is wrong.
 *
 * Every other workspace goes without: the rubric is generated from its sector
 * preset, and an empty profile drops the track-record criterion out of the
 * denominator.
 *
 * Screening and the settings screen call this same function. Splitting them
 * would let the rubric on screen drift away from the rubric being applied, and
 * nobody would notice.
 */

export const DEFAULT_TENANT_ID = "default";

export type ScoringTenant = {
  id: string;
  name: string;
  preset: string;
  criteriaMd: string | null;
  profileMd: string | null;
  scoring?: TenantScoring;
};

const CRITERIA_DIR = path.join(process.cwd(), "criteria");

function readFileOr(file: string): string {
  const p = path.join(CRITERIA_DIR, file);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

export type Documents = {
  criteria: string;
  profile: string;
  /** Read from `criteria/*.md` rather than from the workspace's own copy. */
  fromFiles: boolean;
};

export function effectiveDocuments(tenant?: ScoringTenant): Documents {
  if (!tenant || tenant.id === DEFAULT_TENANT_ID) {
    const criteriaMd = tenant?.criteriaMd?.trim();
    const profileMd = tenant?.profileMd?.trim();
    return {
      criteria: criteriaMd || readFileOr("criteria.md"),
      profile: profileMd ?? readFileOr("company-profile.md"),
      fromFiles: !criteriaMd,
    };
  }

  return {
    criteria:
      tenant.criteriaMd?.trim() ||
      // Present once onboarding finishes. Missing means screening ran mid-setup,
      // and using the operator's rubric there would be wrong.
      buildCriteria({ companyName: tenant.name, preset: getPreset(tenant.preset) }),
    profile: tenant.profileMd?.trim() ?? "",
    fromFiles: false,
  };
}
