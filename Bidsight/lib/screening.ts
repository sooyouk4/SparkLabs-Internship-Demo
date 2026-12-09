/**
 * Local screening engine.
 *
 * The original system sent the rubric, the company profile and the extracted
 * attachment text to a hosted model, and read back a structured verdict. This
 * demo makes no network calls, so the same verdict shape is produced by rules
 * that run here.
 *
 * Two properties are deliberate:
 *
 *  - **Deterministic.** The same tender and the same documents always produce
 *    the same score, the same reasons and the same wording. Nothing depends on
 *    sampling, wall-clock time or call order.
 *  - **Quotable.** Every finding carries the line it came from. A reviewer who
 *    disagrees can see exactly which sentence produced the number, which was
 *    the part of the original workflow worth keeping.
 *
 * Rules are weaker than a model at reading intent, and the engine says so: when
 * the evidence is thin it sets `needsReview` rather than committing, and the
 * dashboard surfaces that as its own state.
 */

import { getPreset } from "@/lib/presets";
import { effectiveDocuments, type ScoringTenant } from "@/lib/documents";
import { DEFAULT_SCORING } from "@/lib/tenant-scoring";
import { matchedStrongKeywords } from "@/lib/keywords";
import { buildExcerpt, type ExtractResult } from "@/lib/attachments";
import { classifyDoc } from "@/lib/doc-roles";
import {
  daysUntil,
  scoreBudget,
  scoreDeadline,
  scoreOverall,
  scoreStaff,
  totalScore,
} from "@/lib/scoring";
import type { NoticeRow, ScoreSet } from "@/lib/types";

export type Verdict = {
  relevant: boolean;
  relevantReason: string;
  requiresDirectInvestment: boolean;
  directInvestmentReason: string;
  /** One of the preset's exclusion types, or "none". */
  avoidType: string;
  avoidReason: string;
  orgType: "Public body" | "Private" | "Unknown";
  projectPeriod: string;
  kpiIssue: string;
  notes: string;
  budgetEstimate: number;
  laborRatio: "high" | "low" | "unknown";
  laborRatioReason: string;
  staffCount: number;
  staffCountStated: boolean;
  staffReason: string;
  onsiteHeadcount: number;
  scoreOnsite: number;
  onsiteReason: string;
  scoreTrackRecord: number | null;
  trackRecordReason: string;
  budgetReason: string;
  summary: string;
  recommendation: string;
  /** The engine wants a person to look before this counts as decided. */
  needsReview: boolean;
  needsReviewReason: string;
};

export type Evaluated = {
  noticeId: string;
  verdict: Verdict;
  scores: ScoreSet;
  total: number;
  maxPossible: number;
  dday: number | null;
  rationale: Record<string, string>;
};

/* ── Evidence helpers ─────────────────────────────────────────────────── */

/** Find the first line matching a pattern, trimmed for display. */
function findLine(lines: string[], re: RegExp): string | null {
  for (const l of lines) {
    if (re.test(l)) return l.replace(/\s+/g, " ").trim();
  }
  return null;
}

/**
 * Match across line breaks, and quote a readable window around the hit.
 *
 * Line-by-line matching misses the common case where a clause wraps: "on-site
 * presence at the programme office for" ends one line and "2 days per week"
 * begins the next. Searching the flattened text finds it; the window keeps the
 * quote short enough to read.
 */
function findAcross(flat: string, re: RegExp, span = 150): { text: string; match: RegExpExecArray } | null {
  const m = re.exec(flat);
  if (!m) return null;
  // Snap the window back to a word boundary — a quote starting mid-word reads
  // like a bug rather than an excerpt.
  let start = Math.max(0, m.index - 20);
  while (start > 0 && !/\s/.test(flat[start - 1])) start--;
  return { text: flat.slice(start, start + span).replace(/\s+/g, " ").trim(), match: m };
}

/** Count how many distinct patterns hit, and keep one quotable line each. */
function countSignals(
  lines: string[],
  patterns: RegExp[],
): { hits: number; quotes: string[] } {
  const quotes: string[] = [];
  let hits = 0;
  for (const p of patterns) {
    const l = findLine(lines, p);
    if (l) {
      hits++;
      if (quotes.length < 2) quotes.push(l);
    }
  }
  return { hits, quotes };
}

function shorten(s: string, max = 110): string {
  let t = s.replace(/\s+/g, " ").trim();
  // A quoted line ends where the document wrapped, not where the sentence did,
  // so a clause like "Monthly progress reporting by" was being shown whole and
  // reading as a bug. If the line holds a complete sentence, quote that.
  const lastStop = t.lastIndexOf(". ");
  if (lastStop > 24 && lastStop < t.length - 2) t = t.slice(0, lastStop + 1);
  if (t.length <= max) return t;
  // Cut on a word, not mid-syllable, and drop trailing punctuation so the
  // ellipsis does not follow a stray comma. A quote that stops in the middle
  // of a word reads as a bug rather than an excerpt.
  const cut = t.slice(0, max - 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:.]+$/, "")}…`;
}

/**
 * Join clauses that each already end in a full stop.
 *
 * Without this the generated rationale produced `…share of total 62%".; on-site`
 * — the quote's own full stop, then the separator. Strip the end punctuation
 * from every clause and let the separator do the work.
 */
function joinClauses(parts: string[], sep = "; "): string {
  return parts
    .map((x) => x.trim().replace(/[.;,]+$/, ""))
    .filter(Boolean)
    .join(sep);
}

/* ── Exclusion rules ──────────────────────────────────────────────────── */

const DIRECT_INVESTMENT = [
  /\b(seed|equity)\s+(invest\w*|capital|cheque)\b/i,
  /\bmatching\s+fund\b/i,
  /\bdeploy\s+[^.]{0,40}\bcapital\b/i,
  /\bequity\s+stake\b/i,
  /\binvestment\s+commitment\s+letter\b/i,
  /\bown\s+capital\b/i,
];

/**
 * Signals per exclusion type.
 *
 * These deliberately look for *scope* language rather than title words. The
 * failure the original system kept hitting was excluding a genuine acceleration
 * contract because "consulting" appeared once in a needs-analysis task.
 */
const AVOID_SIGNALS: Record<string, RegExp[]> = {
  "facilities-other": [
    /\b(hvac|heating,\s*ventilation|building\s*maintenance|planned\s*maintenance|reactive\s*maintenance)\b/i,
    /\b(cleaning\s*services|security\s*guard|security\s*cover|groundskeeping|janitorial)\b/i,
    /\b(facilit(?:y|ies)\s*management|plant\s*(?:supply|replacement)|refurbish\w*)\b/i,
    /\bbill\s*of\s*quantities\b/i,
  ],
  "marketing-comms": [
    /\b(promotional\s*(?:video|material)|publicity\s*material|campaign\s*assets)\b/i,
    /\b(video\s*production|post-?production|scripting)\b/i,
    /\b(paid\s*social|social\s*media\s*campaign|media\s*buying|press\s*liaison)\b/i,
    /\b(brochure|printed\s*brochure|impressions)\b/i,
  ],
  "study-tour": [
    /\bstudy\s*(?:tour|visit)\b/i,
    /\b(flights?\s*and\s*accommodation|accommodation\s*booking|full\s*itinerary)\b/i,
    /\bcultural\s*visit\b/i,
  ],
  "export-promotion": [
    /\btrade\s*mission\b/i,
    /\bbuyer\s*matching\b/i,
    /\b(overseas\s*buyers|export\s*leads|trade\s*fairs?)\b/i,
  ],
  "research-report": [
    /\b(benchmarking\s*study|literature\s*review|survey\s*instrument)\b/i,
    /\b(final\s*(?:research\s*)?report|interim\s*report)\b/i,
    /\b(comparative\s*analysis|comparator\s*regions?)\b/i,
  ],
  "policy-consulting": [
    /\b(governance\s*framework|operating\s*model\s*(?:re)?design)\b/i,
    /\b(assessment\s*framework|standardisation|standardization)\b/i,
  ],
  "event-management": [
    /\b(festival|award\s*ceremony|exhibition\s*stand|venue\s*build|staging)\b/i,
  ],
};

/**
 * The two-gate test from the rubric.
 *
 * Gate one: are the beneficiaries startups or founders?
 * Gate two: is the purpose their growth, not the running of an event?
 *
 * A tender that clears both stays in scope even when part of its scope reads
 * like something on the exclusion list.
 */
const BENEFICIARY_SIGNALS = [
  /\b(startups?|founders?|early-?stage\s*(?:companies|firms)|pre-?founding\s*teams?)\b/i,
  /\b(cohort|participating\s*companies|selected\s*companies|participating\s*firms?)\b/i,
];

const PURPOSE_SIGNALS = [
  /\b(recruit|open\s*call|screening|selection|select)\b[^.]{0,60}\b(startups?|companies|teams?|founders?)\b/i,
  /\b(accelerat\w*|incubat\w*|scale-?up)\b/i,
  /\b(investor\s*readiness|demo\s*day|pitch\s*(?:coaching|event|day)|investor\s*(?:introduction|showcase))\b/i,
  /\b(mentor\w*|coaching)\b/i,
  /\b(proof-?of-?concept\s*track|commercialisation|commercialization)\b/i,
  // A founder school is programme delivery even without the word "accelerator".
  /\b(founder\s*school|curriculum|cohort\s*sessions?|capability\s*building)\b/i,
  /\b(closing\s*showcase|programme\s*completion|complete\s*the\s*programme)\b/i,
];

/** Explicit statements that this contract has nothing to do with the programme. */
const DISCLAIMER_SIGNALS = [
  /\bno\s*role\s*in\b[^.]{0,80}\b(programme|program|tenant|accelerator|coaching)\b/i,
  /\bout\s*of\s*scope\s*for\s*this\s*contract\b/i,
  /\bdelivered\s*by\s*a\s*separate\b/i,
];

/* ── Fact extraction ──────────────────────────────────────────────────── */

function readStaff(lines: string[]): { count: number; stated: boolean; reason: string } {
  const patterns: RegExp[] = [
    /dedicated\s*team\s*of\s*(?:around\s*|approximately\s*)?(\d+)/i,
    /dedicated\s*team\s*of\s*(\d+)\s*(?:staff|people|researchers)/i,
    /(\d+)\s*(?:full-?time|fte)\b/i,
    /assign\s*(?:a\s*)?(\d+)\s*(?:person|people)/i,
  ];
  for (const p of patterns) {
    const l = findLine(lines, p);
    if (!l) continue;
    const m = p.exec(l);
    if (m?.[1]) {
      return {
        count: Number(m[1]),
        stated: true,
        reason: `Stated in the documents: "${shorten(l)}"`,
      };
    }
  }
  return {
    count: 0,
    stated: false,
    reason:
      "No headcount stated in the documents. Scored at the middle value and excluded from confidence.",
  };
}

function readOnsite(
  lines: string[],
  flat: string,
  staffCount: number,
): { headcount: number; score: number; reason: string } {
  const none = findLine(
    lines,
    /\bno\s*on-?site\s*(?:presence|requirement)\b|\bon-?site\s*presence\s*is\s*not\s*required\b/i,
  );
  if (none) {
    return { headcount: 0, score: 5, reason: `No on-site obligation: "${shorten(none)}"` };
  }

  // "resident on site for the full contract period" — the heaviest form.
  const resident = findAcross(flat, /\bresident\s*on\s*site\b[^.]{0,120}|\bfull-?time\s*(?:presence|residency)\b[^.]{0,120}/i);
  if (resident) {
    return {
      headcount: staffCount > 0 ? staffCount : -1,
      score: 0,
      reason: `Full-time residency required: "${shorten(resident.text, 150)}"`,
    };
  }

  // "on-site presence is required for 1 person, 1 day per week"
  const forPeople = findAcross(flat, /on-?site\s*presence\s*is\s*required\s*for\s*(\d+)\s*person/i);
  if (forPeople) {
    const n = Number(forPeople.match[1] ?? 1);
    return {
      headcount: n,
      score: n <= 1 ? 2 : 0,
      reason:
        n <= 1
          ? `One person on site, coverable by hiring: "${shorten(forPeople.text)}"`
          : `${n} people required on site: "${shorten(forPeople.text)}"`,
    };
  }

  // "on-site presence ... 2 days per week", possibly followed by "N members of
  // the dedicated team must be present". Both clauses routinely wrap lines.
  const weekly = findAcross(flat, /on-?site\s*presence\b[^.]{0,160}?\bdays?\s*per\s*week\b/i, 200);
  if (weekly) {
    const members = /(\d+)\s*members?\s*of\s*the\s*dedicated\s*team\s*must\s*be\s*present/i.exec(flat);
    const n = members ? Number(members[1]) : -1;
    if (n >= 2) {
      return {
        headcount: n,
        score: 0,
        reason: `${n} people on site on a recurring basis: "${shorten(weekly.text, 150)}"`,
      };
    }
    if (n === 1) {
      return { headcount: 1, score: 2, reason: `One person on site: "${shorten(weekly.text, 150)}"` };
    }
    return {
      headcount: -1,
      score: 0,
      reason: `On-site presence required but the number is not stated: "${shorten(weekly.text, 150)}". Read conservatively.`,
    };
  }

  const anyOnsite = findAcross(flat, /[^.]{0,60}\bon-?\s?site\b[^.]{0,90}/i);
  if (anyOnsite) {
    return {
      headcount: -1,
      score: 0,
      reason: `On-site work mentioned without a stated number: "${shorten(anyOnsite.text, 150)}". Read conservatively.`,
    };
  }

  return {
    headcount: 0,
    score: 5,
    reason: "No on-site clause found in the documents — recorded as not stated.",
  };
}

function readBudget(
  lines: string[],
  notice: NoticeRow,
  hasBreakdown: boolean,
): { amount: number; laborRatio: "high" | "low" | "unknown"; budgetReason: string; ratioReason: string } {
  // Prefer the total on a cost breakdown over the tender's headline figure.
  let amount = notice.budget_amount ?? notice.estimated_price ?? 0;
  let budgetReason = notice.budget_amount
    ? "Allocated budget from the tender record."
    : "Estimated price from the tender record.";

  const totalLine = findLine(lines, /^\s*total\s*\t?\s*[\d,]+\s*$/i) ?? findLine(lines, /\btotal\b\s*\t\s*[\d,]+/i);
  if (totalLine) {
    const n = Number((/([\d,]{4,})/.exec(totalLine)?.[1] ?? "").replace(/,/g, ""));
    if (Number.isFinite(n) && n > 0) {
      amount = n;
      budgetReason = `Total taken from the cost breakdown: "${shorten(totalLine)}".`;
    }
  }

  const staffShare = findLine(lines, /staff\s*cost\s*as\s*share\s*of\s*total/i);
  const passThrough = findLine(lines, /pass-?through\s*share\s*of\s*total/i);
  const grantLine = findLine(lines, /\b(sub-?grants?|pass-?through|prize|voucher)\b/i);
  // Whether a cost document was attached at all, as opposed to one that simply
  // does not state the split. The two are different states and must read that way.
  const hasCostDoc = hasBreakdown || totalLine !== null;

  const pct = (l: string | null) => {
    if (!l) return null;
    const m = /(\d{1,3})\s*%/.exec(l);
    return m ? Number(m[1]) : null;
  };
  const share = pct(staffShare);
  const pass = pct(passThrough);

  if (pass !== null && pass >= 50) {
    return {
      amount,
      laborRatio: "low",
      budgetReason,
      ratioReason: `${pass}% of the budget is paid straight through to participating companies: "${shorten(passThrough!)}". The headline value is not what we deliver against.`,
    };
  }
  if (share !== null) {
    return {
      amount,
      laborRatio: share >= 45 ? "high" : "low",
      budgetReason,
      ratioReason:
        share >= 45
          ? `Staff cost is ${share}% of the budget: "${shorten(staffShare!)}".`
          : `Staff cost is only ${share}% of the budget: "${shorten(staffShare!)}".`,
    };
  }
  if (grantLine) {
    return {
      amount,
      laborRatio: "unknown",
      budgetReason,
      ratioReason: `Pass-through funding appears in the documents but no share is stated: "${shorten(grantLine)}".`,
    };
  }
  return {
    amount,
    laborRatio: "unknown",
    budgetReason,
    ratioReason: hasCostDoc
      ? "The cost breakdown does not state how the budget splits, so the staff-cost share is unknown."
      : "No cost breakdown was attached, so the staff-cost share could not be determined.",
  };
}

function readKpi(lines: string[]): string {
  const l =
    findLine(lines, /\bat\s*least\s*\d+[^.]{0,60}/i) ??
    findLine(lines, /\bno\s*fewer\s*than\s*\d+[^.]{0,60}/i) ??
    findLine(lines, /\b\d+\s*per\s*cent\b[^.]{0,60}/i);
  if (!l) return "";
  const m =
    /(at\s*least\s*\d+[^.;]{0,60})/i.exec(l) ??
    /(no\s*fewer\s*than\s*\d+[^.;]{0,60})/i.exec(l) ??
    /(\d+\s*per\s*cent[^.;]{0,60})/i.exec(l);
  return shorten(m?.[1] ?? l, 70);
}

/**
 * The contract period.
 *
 * Documents put the duration on the line *after* the "Contract period" heading
 * as often as on the heading itself, so the heading is used as an anchor and
 * the following lines are read. Falling back to the first duration phrase
 * anywhere would pick up sentences about event schedules instead.
 */
function readPeriod(lines: string[]): string {
  const anchor = lines.findIndex((l) => /^\s*\d*\.?\s*contract\s*period\b/i.test(l));
  if (anchor >= 0) {
    for (const l of lines.slice(anchor + 1, anchor + 3)) {
      const t = l.replace(/^\d+(\.\d+)?\s*/, "").trim();
      if (t.length > 3) return shorten(t, 150);
    }
  }
  const l =
    findLine(lines, /^\s*(?:twelve|twenty-four|six|ten|thirty-six)\s*months?\b/i) ??
    findLine(lines, /\bfrom\s*(?:contract\s*)?signature\s*(?:to|until)\b/i) ??
    findLine(lines, /\bfrom\s*signature\s*to\b/i);
  if (!l) return "";
  return shorten(l.replace(/^\d+(\.\d+)?\s*/, ""), 150);
}

function readNotes(lines: string[]): string {
  const notes: string[] = [];
  if (findLine(lines, /\bconsortium\s*bids?\s*are\s*permitted\b|\bconsortium\s*bids?\b/i)) {
    notes.push("Consortium permitted");
  }
  if (findLine(lines, /\bin\s*person\b.{0,40}\bsubmission\b|\bdelivered\s*in\s*person\b/i)) {
    notes.push("In-person submission");
  }
  if (findLine(lines, /\bmust\s*evidence\b[^.]{0,60}\b(engagement|programme|delivery)\b/i)) {
    notes.push("Prior-experience requirement");
  }
  if (findLine(lines, /\bopen\s*to\s*negotiation\b/i)) {
    notes.push("Terms negotiable");
  }
  if (findLine(lines, /\bextendable\b|\b1\+1\+1\b/i)) {
    notes.push("Multi-year extension option");
  }
  return notes.slice(0, 3).join(" · ");
}

/**
 * Track record, judged against the company profile document.
 *
 * Empty profile means the criterion is dropped from the denominator rather than
 * guessed at — a score for experience nobody can see moves the ranking for no
 * reason.
 */
function readTrackRecord(
  profile: string,
  notice: NoticeRow,
): { score: number | null; reason: string } {
  if (!profile.trim()) {
    return {
      score: null,
      reason:
        "The company profile is empty, so this criterion is excluded from the denominator. Fill it in from the settings screen.",
    };
  }

  const agency = (notice.notice_institution ?? "").trim();
  const hay = profile.toLowerCase();

  if (agency.length >= 4 && hay.includes(agency.toLowerCase())) {
    // A repeat client appears in the dedicated table, which is the strongest form.
    const repeatSection = profile.split(/##\s*Repeat clients/i)[1]?.split(/\n##\s/)[0] ?? "";
    if (repeatSection.toLowerCase().includes(agency.toLowerCase())) {
      return { score: 5, reason: `${agency} is a repeat client in the company profile.` };
    }
    return { score: 4, reason: `${agency} appears in the company profile track record.` };
  }

  const core = /accelerat|incubat|investor readiness|demo day|cohort/i;
  const title = notice.title;
  if (core.test(title) && core.test(profile)) {
    return {
      score: 3,
      reason: "Comparable programme type in the profile, but no prior work with this buying authority.",
    };
  }
  if (/startup|venture|programme|innovation/i.test(title)) {
    return { score: 2, reason: "Adjacent experience only — no comparable engagement in the profile." };
  }
  return { score: 1, reason: "No comparable engagement found in the company profile." };
}

/* ── The engine ───────────────────────────────────────────────────────── */

function classifyScope(
  lines: string[],
  avoidTypes: readonly string[],
): {
  avoidType: string;
  avoidReason: string;
  programmeHits: number;
  beneficiaryHits: number;
  disclaimer: string | null;
} {
  const beneficiary = countSignals(lines, BENEFICIARY_SIGNALS);
  const purpose = countSignals(lines, PURPOSE_SIGNALS);
  const disclaimer = findLine(lines, DISCLAIMER_SIGNALS[0]) ??
    findLine(lines, DISCLAIMER_SIGNALS[1]) ??
    findLine(lines, DISCLAIMER_SIGNALS[2]);

  // Score every exclusion type this workspace actually uses.
  const scored = avoidTypes
    .map((type) => ({ type, ...countSignals(lines, AVOID_SIGNALS[type] ?? []) }))
    .filter((s) => s.hits > 0)
    .sort((a, b) => b.hits - a.hits);

  const strongest = scored[0];

  // Demo days and pitch events are investor readiness, not event management.
  const investorEvent = findLine(lines, /\b(demo\s*day|pitch\s*(?:day|event)|investor\s*showcase)\b/i);
  const usable =
    strongest && strongest.type === "event-management" && investorEvent ? scored[1] : strongest;

  if (!usable) {
    return {
      avoidType: "none",
      avoidReason: "",
      programmeHits: purpose.hits,
      beneficiaryHits: beneficiary.hits,
      disclaimer,
    };
  }

  // Two-gate rescue: strong programme evidence outweighs a partial match on the
  // exclusion list, unless the documents explicitly disclaim programme work.
  const gatesPass = beneficiary.hits >= 1 && purpose.hits >= 2 && !disclaimer;
  if (gatesPass && usable.hits <= purpose.hits) {
    return {
      avoidType: "none",
      avoidReason: "",
      programmeHits: purpose.hits,
      beneficiaryHits: beneficiary.hits,
      disclaimer,
    };
  }

  return {
    avoidType: usable.type,
    avoidReason: usable.quotes.map((q) => `"${shorten(q)}"`).join(" / "),
    programmeHits: purpose.hits,
    beneficiaryHits: beneficiary.hits,
    disclaimer,
  };
}

function buildRecommendation(v: {
  relevant: boolean;
  avoidType: string;
  avoidReason: string;
  directInvestment: boolean;
  directReason: string;
  scores: ScoreSet;
  total: number;
  maxPossible: number;
  dday: number | null;
  onsiteReason: string;
  staffReason: string;
  budgetReason: string;
  ratioReason: string;
  trackReason: string;
  kpi: string;
  needsReview: boolean;
  needsReviewReason: string;
}): string {
  if (v.directInvestment) {
    return (
      `Not recommended. The tender requires the delivery partner to commit its own capital, ` +
      `which is an outright exclusion regardless of score. Evidence: ${v.directReason} ` +
      `Everything else about the tender is irrelevant once this condition applies.`
    );
  }
  if (!v.relevant && v.avoidType === "none") {
    return (
      "Not treated as in scope. No exclusion applies — there is simply not enough " +
      "programme-delivery evidence in the scope of work to be confident either way. " +
      "Flagged for review, because dropping something on thin evidence is the expensive mistake: " +
      'it stays visible with the "in scope only" filter switched off.'
    );
  }
  if (!v.relevant) {
    return (
      `Excluded as ${v.avoidType}. The scope of work, not the title, decides this. ` +
      `Evidence: ${v.avoidReason} ` +
      `It remains visible with the "in scope only" filter switched off, so the exclusion can be checked.`
    );
  }

  const pct = v.maxPossible > 0 ? v.total / v.maxPossible : 0;
  const verdict =
    pct >= 0.85
      ? "Strong recommend"
      : pct >= 0.7
        ? "Recommend"
        : pct >= 0.5
          ? "Worth reviewing"
          : "Not recommended";

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const push = (score: number | null, label: string, reason: string) => {
    if (score === null) return;
    const line = `${label} (${score}/5) — ${reason}`;
    if (score >= 4) strengths.push(line);
    else if (score <= 2) weaknesses.push(line);
  };
  push(v.scores.deadline, "submission window", v.dday === null ? "no closing date" : `${v.dday} days left`);
  push(v.scores.budget, "contract value", v.ratioReason);
  push(v.scores.staff, "dedicated headcount", v.staffReason);
  push(v.scores.onsite, "on-site requirement", v.onsiteReason);
  push(v.scores.trackRecord, "track record", v.trackReason);

  const parts = [`${verdict} — ${v.total}/${v.maxPossible}.`];
  if (strengths.length) parts.push(`In its favour: ${joinClauses(strengths.slice(0, 3))}.`);
  if (weaknesses.length) parts.push(`Against it: ${joinClauses(weaknesses.slice(0, 3))}.`);
  if (v.kpi) parts.push(`Watch the committed target: ${v.kpi}.`);
  if (v.needsReview) parts.push(`Flagged for review — ${v.needsReviewReason}`);
  return parts.join(" ");
}

/** Screen one tender. Pure: same inputs, same output, every time. */
export function screenNotice(
  notice: NoticeRow,
  attachments: ExtractResult[],
  opts: { tenant?: ScoringTenant } = {},
): Evaluated {
  const { profile } = effectiveDocuments(opts.tenant);
  const preset = getPreset(opts.tenant?.preset);
  const excerpt = buildExcerpt(attachments);

  // Everything the engine reads: title plus every line of readable document text.
  const docText = attachments
    .filter((a) => a.parsed)
    .map((a) => a.text)
    .join("\n");
  const lines = [notice.title, ...docText.split("\n")]
    .map((l) => l.trim())
    .filter(Boolean);

  const hasReadableDoc = attachments.some((a) => a.parsed);
  const hasSimulated = attachments.some((a) => /simulated/i.test(a.note));

  /* — exclusions — */
  const directLine =
    findLine(lines, DIRECT_INVESTMENT[0]) ??
    findLine(lines, DIRECT_INVESTMENT[1]) ??
    findLine(lines, DIRECT_INVESTMENT[2]) ??
    findLine(lines, DIRECT_INVESTMENT[3]) ??
    findLine(lines, DIRECT_INVESTMENT[4]) ??
    findLine(lines, DIRECT_INVESTMENT[5]);
  // "does not require the partner to make any financial investment" is the
  // opposite statement and must not trip the rule.
  const negated =
    directLine !== null &&
    /\b(not\s*required|does\s*not\s*require|is\s*not\s*required|no\s*requirement)\b/i.test(directLine);
  const requiresDirectInvestment = directLine !== null && !negated;

  const scope = classifyScope(
    lines,
    preset.avoidTypes.map((a) => a.type),
  );

  /* — facts — */
  // Flattened text for clauses that wrap across lines.
  const flat = lines.join(" ");
  const hasBreakdown = attachments.some(
    (a) => a.parsed && /cost|price|budget|quantit/i.test(a.name),
  );

  const staff = readStaff(lines);
  const onsite = readOnsite(lines, flat, staff.count);
  const budget = readBudget(lines, notice, hasBreakdown);
  const kpi = readKpi(lines);
  const period = readPeriod(lines);
  const notes = readNotes(lines);
  const track = readTrackRecord(profile, notice);

  /* — in scope? — */
  const strongHits = matchedStrongKeywords(notice.title);
  const avoided = scope.avoidType !== "none";
  let relevant = !avoided;
  let relevantReason: string;

  if (requiresDirectInvestment) {
    relevant = false;
    relevantReason = `Excluded — the delivery partner must invest its own capital. ${`"${shorten(directLine!)}"`}`;
  } else if (avoided) {
    relevant = false;
    relevantReason =
      `Excluded as ${scope.avoidType}. The scope of work decides this, not the title` +
      (strongHits.length
        ? ` — the title matches ${strongHits.join(", ")}, but an exclusion outranks a keyword rescue`
        : "") +
      `. Evidence: ${scope.avoidReason}` +
      (scope.disclaimer ? ` The documents also state: "${shorten(scope.disclaimer)}"` : "");
  } else if (strongHits.length > 0) {
    relevant = true;
    relevantReason = hasReadableDoc
      ? `Core keyword${strongHits.length > 1 ? "s" : ""} ${strongHits.join(", ")} in the title, ` +
        `and the scope of work shows ${scope.programmeHits} programme-delivery signal${scope.programmeHits === 1 ? "" : "s"} ` +
        `against ${scope.beneficiaryHits} beneficiary signal${scope.beneficiaryHits === 1 ? "" : "s"}.`
      : `Kept on the list by the core keyword${strongHits.length > 1 ? "s" : ""} ${strongHits.join(", ")} alone — ` +
        `no attachment could be read, so there is no scope-of-work evidence either way. ` +
        `Keeping it costs a place on the list; dropping it means nobody sees it.`;
  } else {
    relevant = scope.programmeHits >= 2;
    relevantReason = relevant
      ? `In scope on the strength of the scope of work (${scope.programmeHits} programme-delivery signals), even without a core keyword in the title.`
      : "Not enough programme-delivery evidence in the scope of work to treat this as in scope.";
  }

  /* — scores — */
  const dday = daysUntil(notice.closes_at);
  const sc = opts.tenant?.scoring ?? DEFAULT_SCORING;
  const laborRatioHigh = budget.laborRatio === "unknown" ? null : budget.laborRatio === "high";

  const scores: ScoreSet = {
    deadline: scoreDeadline(dday, sc),
    budget: scoreBudget(budget.amount || null, laborRatioHigh, sc),
    staff: scoreStaff(staff.count, staff.stated, sc),
    onsite: onsite.score,
    trackRecord: track.score,
    overall: null,
  };
  scores.overall = scoreOverall([
    scores.deadline,
    scores.budget,
    scores.staff,
    scores.onsite,
    scores.trackRecord,
  ]);
  const { total, maxPossible } = totalScore(scores);

  /* — should a person look first? — */
  const reviewReasons: string[] = [];
  if (!hasReadableDoc) {
    reviewReasons.push("no attachment could be read, so on-site, headcount and cost share are unverified");
  }
  if (hasSimulated) {
    reviewReasons.push("one attachment's extraction is simulated rather than parsed");
  }
  if (avoided && strongHits.length > 0) {
    reviewReasons.push(`the title matches ${strongHits.join(", ")} but the scope of work reads as ${scope.avoidType}`);
  }
  // Dropping something for want of evidence is the mistake that costs most —
  // a tender left on the list can be filtered out, one that vanishes is seen
  // by nobody.
  if (!relevant && !avoided && !requiresDirectInvestment) {
    reviewReasons.push("it was dropped for thin evidence rather than a clear exclusion");
  }
  // Three criteria live only in the statement of work. Losing that one document
  // matters more than losing any other.
  if (
    hasReadableDoc &&
    attachments.some((a) => !a.parsed && classifyDoc(a.name) === "Statement of Work")
  ) {
    reviewReasons.push("the statement of work could not be read, and three criteria depend on it");
  }
  if (!staff.stated && onsite.headcount === 0 && !hasReadableDoc) {
    reviewReasons.push("both people-related criteria fell back to defaults");
  }
  const needsReview = reviewReasons.length > 0;
  const needsReviewReason = reviewReasons.join("; ");

  const summary = relevant
    ? `${scope.programmeHits >= 3 ? "Full programme delivery" : "Programme delivery"}, ${
        onsite.score === 5 ? "no on-site requirement" : "on-site obligation attached"
      }${budget.laborRatio === "low" ? ", budget mostly pass-through" : ""}`
    : requiresDirectInvestment
      ? "Excluded — delivery partner must commit its own capital"
      : scope.avoidType === "none"
        ? "Out of scope — too little programme evidence to be sure"
        : `Excluded — scope reads as ${scope.avoidType}`;

  const recommendation = buildRecommendation({
    relevant,
    avoidType: scope.avoidType,
    avoidReason: scope.avoidReason,
    directInvestment: requiresDirectInvestment,
    directReason: directLine ? `"${shorten(directLine)}"` : "",
    scores,
    total,
    maxPossible,
    dday,
    onsiteReason: onsite.reason,
    staffReason: staff.reason,
    budgetReason: budget.budgetReason,
    ratioReason: budget.ratioReason,
    trackReason: track.reason,
    kpi,
    needsReview,
    needsReviewReason,
  });

  const rationale: Record<string, string> = {
    "In scope": relevantReason,
    "Submission window":
      dday === null
        ? "No closing date, so this criterion cannot be computed."
        : `${dday} days until the tender closes → ${scores.deadline} against the band table.`,
    "Contract value": `${budget.budgetReason} ${budget.ratioReason}`,
    "Dedicated headcount": staff.stated
      ? `${staff.count} people required → ${scores.staff}. ${staff.reason}`
      : `${staff.reason}`,
    "On-site requirement": `${onsite.reason} (people on site: ${
      onsite.headcount === 0
        ? "none"
        : onsite.headcount < 0
          ? "required, number not stated"
          : onsite.headcount
    })`,
    "Track record": track.reason,
    Overall: `Mean of criteria 1–5 → ${scores.overall}.`,
    Evidence: excerpt
      ? `Read ${attachments.filter((a) => a.parsed).length} of ${attachments.length} attachment(s).` +
        (hasSimulated ? " One extraction is simulated, not parsed — treat those findings as illustrative." : "")
      : "No attachment could be read. Judged on tender metadata alone, so on-site, KPI and cost-share confidence is low.",
  };

  const verdict: Verdict = {
    relevant,
    relevantReason,
    requiresDirectInvestment,
    directInvestmentReason: directLine ? `"${shorten(directLine)}"` : "No co-investment obligation found.",
    avoidType: scope.avoidType,
    avoidReason: scope.avoidReason,
    orgType: notice.raw.orgType === "Private" ? "Private" : "Public body",
    projectPeriod: period,
    kpiIssue: kpi,
    notes,
    budgetEstimate: budget.amount,
    laborRatio: budget.laborRatio,
    laborRatioReason: budget.ratioReason,
    staffCount: staff.count,
    staffCountStated: staff.stated,
    staffReason: staff.reason,
    onsiteHeadcount: onsite.headcount,
    scoreOnsite: onsite.score,
    onsiteReason: onsite.reason,
    scoreTrackRecord: track.score,
    trackRecordReason: track.reason,
    budgetReason: budget.budgetReason,
    summary,
    recommendation,
    needsReview,
    needsReviewReason,
  };

  return { noticeId: notice.id, verdict, scores, total, maxPossible, dday, rationale };
}
