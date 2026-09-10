/**
 * Intake keywords.
 *
 * These decide what gets pulled from the source portal at all. The list is
 * editable from the settings screen; this module holds the seed list plus the
 * matching logic.
 *
 * Matching is synchronous because it runs inside list queries. The active list
 * is a module-level snapshot that the store refreshes when it changes.
 *
 * The tier only matters at screening time — intake treats both the same.
 *
 *  - `strong` — if this appears in a title, the tender stays on the review list
 *    even when the screener wants to drop it. Missing a real opportunity costs
 *    more than carrying a false positive.
 *
 *  - `broad` — guarantees intake only. Words like "global" or "programme" show
 *    up on tenders that have nothing to do with us, so forcing them onto the
 *    review list would bury the list in noise.
 */

export type KeywordTier = "strong" | "broad";

export type Keyword = {
  term: string;
  tier: KeywordTier;
  /** Spelling drift absorber — portals are inconsistent about spacing/hyphens. */
  aliases: string[];
  /** Disabled keywords are skipped entirely, without being deleted. */
  enabled: boolean;
};

export const DEFAULT_KEYWORDS: Keyword[] = [
  { term: "startup", tier: "strong", aliases: ["start-up", "start up", "startups"], enabled: true },
  {
    term: "accelerator",
    tier: "strong",
    aliases: ["acceleration", "accelerating", "accelerate"],
    enabled: true,
  },
  { term: "incubation", tier: "strong", aliases: ["incubator", "incubating"], enabled: true },
  { term: "venture", tier: "strong", aliases: ["ventures"], enabled: true },
  {
    term: "investor readiness",
    tier: "strong",
    aliases: ["demo day", "demoday", "pitch day", "investment readiness"],
    enabled: true,
  },
  { term: "scale-up", tier: "broad", aliases: ["scaleup", "scale up"], enabled: true },
  { term: "cohort", tier: "broad", aliases: ["batch"], enabled: true },
  { term: "global", tier: "broad", aliases: ["international", "overseas"], enabled: true },
];

/**
 * Regex aliases applied to the raw text — deliberately not editable in the UI.
 *
 * Two-letter abbreviations cannot be matched as substrings. "IR" (investor
 * relations) matched "IRU repair" and "IR system" in the original data, so it
 * only counts on a word boundary.
 *
 * These stay in code because a bad regex breaks intake silently, and nobody
 * looking at the settings screen would be able to tell.
 */
const REGEX_ALIASES: Record<string, RegExp[]> = {
  "investor readiness": [/(?<![A-Za-z])IR(?![A-Za-z])/],
};

/**
 * Snapshot of the keywords currently in force. Defaults to the seed list so
 * intake never stops just because the store has not been read yet.
 */
let active: Keyword[] = DEFAULT_KEYWORDS;

export function setActiveKeywords(keywords: Keyword[]) {
  // An empty list is ignored. Wiping the list would stop intake completely
  // while the screen still looked healthy.
  if (keywords.length > 0) active = keywords;
}

function enabled(): Keyword[] {
  return active.filter((k) => k.enabled);
}

/** Normalise away spacing and case differences. */
function norm(s: string): string {
  return s.toLowerCase().replace(/[\s-]+/g, "");
}

/**
 * Keywords that match the text, or an empty array.
 * Because matching strips spaces and hyphens, "start-up" and "Start Up" both
 * hit the `startup` entry.
 */
export function matchedKeywords(text: string | null | undefined): string[] {
  if (!text) return [];
  const hay = norm(text);
  const hit: string[] = [];
  for (const kw of enabled()) {
    const forms = [kw.term, ...kw.aliases];
    const byText = forms.some((f) => f && hay.includes(norm(f)));
    const byRegex = (REGEX_ALIASES[kw.term] ?? []).some((re) => re.test(text));
    if (byText || byRegex) hit.push(kw.term);
  }
  return hit;
}

/**
 * Only the `strong` matches. Anything here survives screening regardless of
 * what the screener concluded.
 */
export function matchedStrongKeywords(text: string | null | undefined): string[] {
  const strong = new Set(
    enabled()
      .filter((k) => k.tier === "strong")
      .map((k) => k.term),
  );
  return matchedKeywords(text).filter((k) => strong.has(k));
}
