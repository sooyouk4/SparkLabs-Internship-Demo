/**
 * What role an attachment plays.
 *
 * A single tender can carry ten attachments, of which two or three are worth
 * reading; the rest are boilerplate forms. Deciding the role from the filename
 * means the useless ones are skipped before anything is opened.
 */

export type DocRole =
  | "Statement of Work"
  | "Tender Notice"
  | "Cost Breakdown"
  | "Evaluation Sheet"
  | "Specification"
  | "Form"
  | "Other";

/**
 * Read order. The statement of work comes first because three of the six
 * scoring axes (on-site, headcount, KPI) exist only in that document.
 */
export const ROLE_ORDER: DocRole[] = [
  "Statement of Work",
  "Tender Notice",
  "Cost Breakdown",
  "Evaluation Sheet",
  "Specification",
  "Other",
  "Form",
];

/**
 * Per-role excerpt budget, in characters.
 * `Form: 0` means "never read this at all".
 */
export const ROLE_BUDGET: Record<DocRole, number> = {
  "Statement of Work": 20_000,
  "Tender Notice": 10_000,
  "Cost Breakdown": 6_000,
  "Evaluation Sheet": 4_000,
  Specification: 4_000,
  Other: 4_000,
  Form: 0,
};

/** Order is priority — the first pattern that matches wins. */
const ROLE_PATTERNS: [DocRole, RegExp][] = [
  // Forms are filtered first. "Proposal template" contains "proposal", so
  // leaving this rule later would misfile it as a statement of work.
  ["Form", /\b(form|template|declaration|undertaking|consent|affidavit|checklist|cover\s*sheet|integrity)\b/i],
  ["Statement of Work", /\b(statement\s*of\s*work|sow|scope\s*of\s*work|terms\s*of\s*reference|tor|rfp|request\s*for\s*proposal|service\s*description)\b/i],
  ["Cost Breakdown", /\b(cost\s*break|budget\s*break|price\s*schedule|bill\s*of\s*quantities|boq|cost\s*estimate|budget\s*sheet)\b/i],
  ["Evaluation Sheet", /\b(evaluation|scoring|assessment\s*criteria|award\s*criteria|weighting)\b/i],
  ["Specification", /\b(specification|spec|technical\s*requirements)\b/i],
  // Last, because "notice" turns up inside other document names too.
  ["Tender Notice", /\b(tender\s*notice|contract\s*notice|invitation\s*to\s*tender|itt|notice|addendum|corrigendum|special\s*conditions)\b/i],
];

export function classifyDoc(name: string): DocRole {
  const n = name.replace(/\.[a-z0-9]{1,5}$/i, "");
  for (const [role, re] of ROLE_PATTERNS) if (re.test(n)) return role;
  return "Other";
}

/**
 * Different roles need different signals.
 *
 * Hunting for "on-site" in a tender notice is wasted effort, while in a cost
 * breakdown the ratio of staff cost to pass-through grant money is what moves
 * the budget score.
 */
const SIGNAL_COMMON = [/contract\s*period|delivery\s*period|engagement\s*period|duration/i];

export const ROLE_SIGNALS: Record<DocRole, RegExp[]> = {
  "Statement of Work": [
    /on-?site|onsite|co-?location|secondment|premises|days?\s*per\s*week|attendance/i,
    /dedicated|core\s*team|key\s*personnel|staffing|team\s*composition|full-?time\s*equivalent|fte/i,
    /kpi|target|performance\s*indicator|at\s*least\s*\d+|no\s*fewer\s*than|\d+\s*companies/i,
    /scope|deliverable|work\s*package|reporting|milestone/i,
    ...SIGNAL_COMMON,
  ],
  "Tender Notice": [
    /eligib|qualification|restricted\s*to|prior\s*experience|turnover\s*requirement/i,
    /consortium|joint\s*venture|subcontract/i,
    /award\s*method|most\s*economically|negotiated\s*procedure|evaluation\s*method/i,
    /in\s*person|hand\s*delivery|submission\s*deadline|bid\s*bond|briefing/i,
    ...SIGNAL_COMMON,
  ],
  "Cost Breakdown": [
    /staff\s*cost|personnel|labour|direct\s*cost|overhead|management\s*fee|margin/i,
    /grant|award\s*fund|prize|voucher|pass-?through|disburse|sub-?grant/i,
    /total|subtotal|sum/i,
  ],
  "Evaluation Sheet": [/weight|criter|qualitative|quantitative|bonus|deduction|maximum\s*score/i],
  Specification: [/specification|performance|requirement|function/i, ...SIGNAL_COMMON],
  Other: [/on-?site|dedicated|staff\s*cost|kpi|eligib/i, ...SIGNAL_COMMON],
  Form: [],
};

/* ── Collapsing duplicate formats of the same document ─────────────────── */

/** Extraction confidence, best first. */
const EXT_PREFERENCE = ["pdf", "hwpx", "docx", "odt", "txt", "hwp", "zip"];

function extOf(name: string): string {
  return name.split(/[?#]/)[0].match(/\.([a-z0-9]{1,5})$/i)?.[1]?.toLowerCase() ?? "";
}

/**
 * A key for "is this the same document".
 * Buying authorities routinely upload one document twice:
 *   "Statement of Work.hwp" / "Statement of Work (converted).pdf"
 */
function docKey(name: string): string {
  return name
    .replace(/\.[a-z0-9]{1,5}$/i, "")
    .replace(/\(?\s*(converted|copy|scan|pdf|hwp|v\d+)\s*\)?/gi, "")
    .replace(/[-_\s()[\]]/g, "")
    .replace(/\d+$/, "")
    .toLowerCase();
}

/**
 * When one document arrives in several formats, keep the one that reads best.
 * This is what keeps the heuristic HWP path from mattering very often — most
 * legacy files ship alongside a PDF copy.
 */
export function preferBestFormat<T extends { name: string }>(refs: T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const r of refs) {
    const k = docKey(r.name);
    const g = groups.get(k);
    if (g) g.push(r);
    else groups.set(k, [r]);
  }

  const rank = (n: string) => {
    const i = EXT_PREFERENCE.indexOf(extOf(n));
    return i < 0 ? EXT_PREFERENCE.length : i;
  };

  const out: T[] = [];
  for (const g of groups.values()) {
    out.push(g.length === 1 ? g[0] : [...g].sort((a, b) => rank(a.name) - rank(b.name))[0]);
  }
  return out;
}

/** Drop forms, collapse duplicate formats, sort by role priority. */
export function selectDocs<T extends { name: string }>(refs: T[], limit: number): T[] {
  const useful = refs.filter((r) => classifyDoc(r.name) !== "Form");
  const deduped = preferBestFormat(useful);
  return deduped
    .sort(
      (a, b) => ROLE_ORDER.indexOf(classifyDoc(a.name)) - ROLE_ORDER.indexOf(classifyDoc(b.name)),
    )
    .slice(0, limit);
}
