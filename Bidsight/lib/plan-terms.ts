/**
 * Pull matching vocabulary out of a company's business plan.
 *
 * ── Why this is counted rather than read ──────────────────────────────
 *
 * With a portfolio of companies, sending every document through a model means
 * re-running it whenever a document changes and worrying about cache validity
 * every time the matching screen opens. What is needed here is "words this
 * company uses a lot", and counting answers that.
 *
 * ── What counts as a term ─────────────────────────────────────────────
 *
 * Something the company says often that could plausibly appear in a tender.
 * Two filters:
 *
 *   1. Drop stop words — "programme", "service", "delivery" appear in every
 *      business plan. Leaving them in gives every company the same vocabulary,
 *      which is the situation this was meant to fix.
 *   2. Drop rare words — anything mentioned once is incidental.
 *
 * The result is attached as `broad` keywords. It is counted from a document, so
 * it must weigh less than a term a person chose deliberately.
 */

/**
 * Words present in every business plan. Kept out because they destroy the
 * discrimination the terms exist to provide.
 *
 * Domain words (health, logistics, finance) are deliberately **not** here —
 * those are exactly what separates one company from another.
 */
const STOP = new Set([
  "the", "and", "for", "with", "our", "that", "this", "from", "into", "across",
  "company", "companies", "business", "service", "services", "customer", "market",
  "revenue", "growth", "strategy", "strategic", "objective", "deliver", "delivery",
  "delivered", "operate", "operations", "management", "manage", "provide", "provides",
  "support", "supporting", "expand", "improve", "enhance", "leverage", "based",
  "focus", "focused", "through", "about", "related", "clients", "client", "work",
  "works", "team", "teams", "year", "years", "quarter", "over", "under", "case",
  "possible", "required", "planned", "contract", "contracts", "engagement",
  "engagements", "progress", "complete", "completed", "result", "results",
  "effect", "approach", "summary", "overview", "current", "programme", "program",
  "programmes", "programs", "project", "projects", "sector", "public", "national",
  "regional", "have", "been", "will", "each", "their", "them", "they", "which",
  "where", "when", "also", "most", "more", "than", "these", "those", "such",
]);

/** Words of three or more letters, or a two-letter acronym. */
const TOKEN = /[A-Za-z][A-Za-z0-9-]{1,}/g;

export type PlanTerm = { term: string; count: number };

/**
 * Terms by frequency.
 *
 * @param limit how many to keep — too many and one will match any tender,
 *              which is noise again.
 */
export function planTerms(md: string | null | undefined, limit = 12): PlanTerm[] {
  if (!md?.trim()) return [];

  const count = new Map<string, number>();
  for (const raw of md.match(TOKEN) ?? []) {
    const key = raw.trim().toLowerCase();
    if (key.length < 2) continue;
    if (STOP.has(key)) continue;
    count.set(key, (count.get(key) ?? 0) + 1);
  }

  /*
    Filtering by length is wrong. The first attempt required four letters or
    more, and the words that actually separate companies were "data", "port",
    "health", "green" — plus acronyms like AI and VR, which are two.

    So the filter is frequency, not length. A short word has to appear three
    times before it counts as characteristic; anything longer needs two.
  */
  return [...count.entries()]
    .filter(([term, n]) => (term.length <= 3 ? n >= 3 : n >= 2))
    .map(([term, n]) => ({ term, count: n }))
    .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term))
    .slice(0, limit);
}
