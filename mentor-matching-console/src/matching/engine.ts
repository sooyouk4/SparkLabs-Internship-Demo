// ============================================================================
//  engine.ts — deterministic local matching for the public demo.
//
//  WHAT THIS IS
//  The original internal product ran a two-stage pipeline: a heuristic scorer
//  in the browser, then an LLM rerank pass whose job was to stop score
//  inflation between companies that shared surface vocabulary but operated in
//  different industries. This file reproduces the *behaviour* of that rerank
//  pass with plain, auditable TypeScript.
//
//  WHAT THIS IS NOT
//  There is no language model here and no network call anywhere in this file.
//  Nothing in it reads the clock or a random source, so the same inputs always
//  produce byte-identical output. The UI labels these results as a local
//  simulation rather than as model output, and it should stay that way.
//
//  The rules below are a direct transcription of the instructions the original
//  prompt gave the model — score honestly, never let a shared *method* keyword
//  ("generative AI", "SaaS", "automation") read as a shared *market*, keep a
//  weakly related candidate in the list but score it low, and always say in the
//  caveat when the industry differs.
// ============================================================================

import { INDUSTRY_TAX, INDUSTRY_MAJORS, INDUSTRY_TECH, normalizeIndustryTax } from "./taxonomy";

/* ============================ shared types ============================ */

export interface IndustryTaxLike {
  major?: string | null;
  sub?: string[];
  tech?: string[];
  model?: string[];
}

/** A company or applicant record, loosely typed — the console stores extras. */
export interface Record_ {
  id: string;
  company?: string;
  sector?: string[];
  problem?: string;
  solution?: string;
  target?: string;
  history?: string;
  expReal?: string;
  detail?: string;
  vertical?: string[];
  adviseTopics?: string[];
  adviseReal?: string[];
  helpWanted?: string[];
  helpVerified?: boolean;
  industryTax?: IndustryTaxLike | null;
  customerType?: { target?: string[]; decision?: string | null; sales?: string[] } | null;
  problemFn?: { core?: string[]; features?: string[]; scenario?: string[] } | null;
  stage?: { round?: string | null; team?: string | null; maturity?: string | null } | null;
  isMockProfile?: boolean;
  noProfile?: boolean;
  mentorCapacity?: number;
  [k: string]: unknown;
}

/** One entry of the heuristic pass, as produced by scoreAll() in App.jsx. */
export interface Candidate {
  a: Record_;
  raw: number;
  sectorSim: number;
  solSim: number;
  probSim: number;
  tarSim: number;
  expSim: number;
  sectorSimRaw?: number;
  solSimRaw?: number;
  [k: string]: unknown;
}

/** The five scored axes, in fixed order. Used as keys throughout the UI. */
export const DIMS = ["Industry", "Solution", "Problem", "Target", "Experience"] as const;
export type Dim = (typeof DIMS)[number];

export interface RerankEntry {
  id: string;
  score: number;
  bars: Record<Dim, number>;
  pros: string;
  watch: string;
  reason: string;
  /**
   * True for the one candidate that reads most like the applicant while selling
   * into a different market. The console keeps it visible at its corrected
   * score so the suppression is auditable rather than silent.
   */
  lookalike?: boolean;
}

export interface RerankResult {
  map: Record<string, RerankEntry>;
  /** Kept for interface parity with the original call site. Always null here. */
  usage: null;
  /** Kept for parity: the local pass never truncates, so always 0. */
  partial: number;
}

/* ============================ text utilities ============================ */

const STOP = new Set(
  (
    "the a an and or for of to in on with is are be by from as at into that this it its their our your they we you " +
    "platform solution service product company startup business market customer customers team using use uses used " +
    "based enable enables enabling help helps helping make makes making build builds building provide provides " +
    "software tool tools system systems data new more most than then so but not can cannot without one two three"
  ).split(/\s+/)
);

export function tokenize(s: string | undefined | null): string[] {
  if (!s) return [];
  return (String(s).toLowerCase().match(/[a-z0-9]{2,}/g) || []).filter((t) => !STOP.has(t));
}

/**
 * Method words. These describe how a company builds, never which market it
 * sells into. Two companies both described as "AI automation SaaS" have told
 * you nothing about whether they share a customer. Every one of these is
 * excluded from industry judgement and, when an overlap consists mostly of
 * them, actively penalised.
 */
export const GENERIC_TOKENS = new Set([
  "ai",
  "ml",
  "llm",
  "generative",
  "genai",
  "artificial",
  "intelligence",
  "machine",
  "learning",
  "model",
  "models",
  "automation",
  "automated",
  "automate",
  "automates",
  "automating",
  "saas",
  "api",
  "cloud",
  "app",
  "apps",
  "mobile",
  "web",
  "digital",
  "online",
  "internet",
  "analytics",
  "dashboard",
  "workflow",
  "workflows",
  "b2b",
  "b2c",
  "marketplace",
  "subscription",
  "engine",
  "infrastructure",
  "technology",
  "tech",
  "scale",
  "scalable",
  "modern",
  "smart",
  "intelligent",
  "seamless",
  "end",
  "first",
]);

const DOMAIN_STOP = new Set([...GENERIC_TOKENS]);

/**
 * Small deterministic concept map. The original blended keyword cosine with
 * hosted embeddings so that "expand into Japan" and "international growth"
 * would match. Rather than pretend to have embeddings, we expand tokens into
 * shared concept symbols — the same synonym-bridging effect, fully inspectable.
 */
const CONCEPTS: Array<[string[], string]> = [
  [["fundraise", "fundraising", "raise", "raising", "investor", "investors", "round", "seed", "series", "capital"], "~capital"],
  [["hire", "hiring", "recruit", "recruiting", "recruitment", "talent", "onboarding", "headcount", "org"], "~people"],
  [["marketing", "growth", "acquisition", "advertising", "ads", "ad", "campaign", "campaigns", "paid", "media", "brand", "creative"], "~demand"],
  [["sales", "selling", "pipeline", "deal", "deals", "quota", "outbound", "buyer", "buyers", "procurement"], "~sales"],
  [["international", "global", "abroad", "overseas", "export", "cross", "border", "market", "entry", "expansion", "territory"], "~global"],
  [["regulation", "regulatory", "regulator", "compliance", "compliant", "licence", "license", "audit", "certification", "clearance"], "~regulated"],
  [["cost", "costs", "margin", "efficiency", "savings", "spend", "budget"], "~cost"],
  [["retention", "churn", "engagement", "loyalty", "repeat"], "~retention"],
  [["manufacturing", "manufacture", "factory", "production", "assembly", "supplier", "supply"], "~makegoods"],
  [["patient", "patients", "clinic", "clinical", "clinician", "hospital", "provider", "care", "health", "medical"], "~health"],
  [["student", "students", "teacher", "teachers", "learner", "learners", "school", "classroom", "curriculum", "learning"], "~education"],
  [["payment", "payments", "payout", "payouts", "settlement", "invoice", "ledger", "banking", "credit", "lending", "insurance", "claims"], "~finance"],
  [["shopper", "shoppers", "retail", "retailer", "store", "shelf", "commerce", "ecommerce", "merchandising"], "~retail"],
  [["video", "audio", "podcast", "film", "series", "content", "creator", "creators", "editorial"], "~media"],
  [["energy", "carbon", "emissions", "climate", "renewable", "sustainability", "recycling", "circular"], "~climate"],
  [["freight", "delivery", "route", "fleet", "logistics", "shipping", "warehouse", "fulfilment", "fulfillment"], "~logistics"],
  [["tenant", "landlord", "property", "lease", "building", "real", "estate", "construction"], "~property"],
  [["farm", "farmer", "crop", "grower", "soil", "agriculture", "food", "grocery", "restaurant"], "~food"],
  [["skincare", "cosmetics", "beauty", "fashion", "apparel", "jewelry", "jewellery", "accessory", "garment"], "~consumergoods"],
];

const CONCEPT_INDEX: Record<string, string> = (() => {
  const m: Record<string, string> = {};
  for (const [words, sym] of CONCEPTS) for (const w of words) m[w] = sym;
  return m;
})();

function expand(tokens: string[]): string[] {
  const out: string[] = [];
  for (const t of tokens) {
    out.push(t);
    const c = CONCEPT_INDEX[t];
    if (c) out.push(c);
  }
  return out;
}

/* ============================ local "embeddings" ============================ */

export const EMBED_DIM = 192;

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Deterministic stand-in for the hosted embedding endpoint the original used.
 * Hashing trick over concept-expanded tokens, L2-normalised, with a signed
 * bucket so unrelated documents land near zero rather than uniformly positive.
 *
 * This is not a semantic embedding and is not presented as one — it exists so
 * the blended keyword/vector code path in the console keeps working offline.
 */
export function embedText(text: string): number[] {
  const v = new Array<number>(EMBED_DIM).fill(0);
  const toks = expand(tokenize(text));
  if (!toks.length) return v;
  for (const t of toks) {
    const h = fnv1a(t);
    const idx = h % EMBED_DIM;
    const sign = (h >>> 16) & 1 ? 1 : -1;
    // Concept symbols carry more weight than raw tokens: they are the part
    // that survives paraphrase.
    v[idx] += sign * (t.charCodeAt(0) === 126 ? 2 : 1);
  }
  let norm = 0;
  for (const x of v) norm += x * x;
  norm = Math.sqrt(norm);
  if (!norm) return v;
  return v.map((x) => x / norm);
}

export function embedTexts(texts: string[]): number[][] {
  return texts.map(embedText);
}

/* ============================ industry relation ============================ */

const norm = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[\s.·/\-_,()&]/g, "");

/** Narrow, market-bearing tags for one record. Method tags are excluded. */
export function industryTags(rec: Record_ | null | undefined): string[] {
  const it = rec?.industryTax;
  return [...(it?.sub || []), ...(rec?.vertical || []), ...(rec?.sector || [])]
    .map(norm)
    .filter((t) => t && !GENERIC_TOKENS.has(t) && !INDUSTRY_TECH.map(norm).includes(t));
}

export type Relation = "same" | "near" | "cross" | "unknown";

/**
 * How two records relate on industry.
 *
 *  same    — both carry a verified major and they agree
 *  near    — majors differ but a narrow tag is shared, or one major was only
 *            inferred from free tags and so is not trusted enough for `same`
 *  cross   — both classifiable, no agreement at any level
 *  unknown — not enough information to compare at all
 */
export function industryRelation(a: Record_, b: Record_): Relation {
  const A = resolveMajor(a);
  const B = resolveMajor(b);
  if (A.major && B.major) {
    if (A.major === B.major) return A.confident && B.confident ? "same" : "near";
    return sharesNarrowTag(a, b) ? "near" : "cross";
  }
  return sharesNarrowTag(a, b) ? "near" : "unknown";
}

export function sharesNarrowTag(a: Record_, b: Record_): boolean {
  const A = new Set(industryTags(a));
  return industryTags(b).some((t) => A.has(t));
}

const TAG_TO_MAJOR: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  const majorKeys = new Set<string>();
  for (const m of INDUSTRY_MAJORS) {
    map[norm(m)] = m;
    majorKeys.add(norm(m));
  }
  const dup = new Set<string>();
  for (const [major, subs] of Object.entries(INDUSTRY_TAX)) {
    for (const s of subs) {
      const k = norm(s);
      if (majorKeys.has(k)) continue;
      if (k in map && map[k] !== major) {
        dup.add(k);
        continue;
      }
      map[k] = major;
    }
  }
  for (const k of dup) delete map[k];

  // Free-text sector tags inherited from the old schema rarely match taxonomy
  // names exactly. Without these aliases a team tagged only "Education" would
  // stay permanently unclassified and be penalised for it.
  const alias: Record<string, string> = {
    education: "Edtech",
    edtech: "Edtech",
    elearning: "Edtech",
    tutoring: "Edtech",
    fintech: "Fintech",
    finance: "Fintech",
    payments: "Fintech",
    banking: "Fintech",
    insurance: "Fintech",
    accounting: "Fintech",
    healthcare: "Healthcare",
    health: "Healthcare",
    medical: "Healthcare",
    biotech: "Healthcare",
    commerce: "Commerce & Retail",
    ecommerce: "Commerce & Retail",
    retail: "Commerce & Retail",
    d2c: "Commerce & Retail",
    logistics: "Mobility, Logistics & Travel",
    mobility: "Mobility, Logistics & Travel",
    travel: "Mobility, Logistics & Travel",
    media: "Media & Entertainment",
    gaming: "Media & Entertainment",
    content: "Media & Entertainment",
    social: "Media & Entertainment",
    audio: "Media & Entertainment",
    beauty: "Beauty, Fashion & Lifestyle",
    fashion: "Beauty, Fashion & Lifestyle",
    pet: "Beauty, Fashion & Lifestyle",
    climate: "Climate & Sustainability",
    energy: "Climate & Sustainability",
    carbon: "Climate & Sustainability",
    materials: "Climate & Sustainability",
    food: "Food & Agtech",
    agriculture: "Food & Agtech",
    manufacturing: "Industrial & Manufacturing",
    industrial: "Industrial & Manufacturing",
    hardware: "Industrial & Manufacturing",
    proptech: "Proptech",
    realestate: "Proptech",
    hr: "Enterprise Software",
    recruiting: "Enterprise Software",
    cybersecurity: "Enterprise Software",
    security: "Enterprise Software",
    crm: "Enterprise Software",
    consulting: "Professional Services",
    design: "Professional Services",
    services: "Professional Services",
    deeptech: "Deep Tech & AI",
    robotics: "Deep Tech & AI",
    semiconductors: "Deep Tech & AI",
  };
  for (const [k, v] of Object.entries(alias)) if (!majorKeys.has(norm(k))) map[norm(k)] = v;

  for (const g of GENERIC_TOKENS) delete map[g];
  return map;
})();

/**
 * Resolve a record's major. A verified `industryTax.major` is trusted outright.
 * Otherwise we vote across free tags — but a single tag is a weak signal and is
 * marked `confident: false`, which caps the relation at `near` and so limits
 * the damage a wrong guess can do.
 */
export function resolveMajor(rec: Record_ | null | undefined): {
  major: string | null;
  inferred: boolean;
  confident: boolean;
} {
  const m = rec?.industryTax?.major;
  if (m && INDUSTRY_TAX[m]) return { major: m, inferred: false, confident: true };

  const votes: Record<string, number> = {};
  for (const t of industryTags(rec)) {
    const hit = TAG_TO_MAJOR[t];
    if (hit) votes[hit] = (votes[hit] || 0) + 1;
  }
  const ranked = Object.entries(votes).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (!ranked.length) return { major: null, inferred: false, confident: false };
  const [major, n] = ranked[0];
  const tied = ranked.length > 1 && ranked[1][1] === n;
  return { major, inferred: true, confident: n >= 2 && !tied };
}

export function industryRelationInferred(a: Record_, b: Record_): boolean {
  return resolveMajor(a).inferred || resolveMajor(b).inferred;
}

/* ============================ overlap analysis ============================ */

export interface OverlapReport {
  /** Market-bearing words present in both records. */
  domain: string[];
  /** Method words present in both records — "AI", "automation", "SaaS"… */
  generic: string[];
  /**
   * Share of the shared vocabulary that is method-only. High values mean the
   * two companies sound alike without being alike, which is the exact failure
   * this engine exists to suppress.
   */
  genericShare: number;
}

function textOf(r: Record_): string {
  return [
    r.problem,
    r.solution,
    r.target,
    (r.sector || []).join(" "),
    (r.vertical || []).join(" "),
    r.expReal || r.history,
  ]
    .filter(Boolean)
    .join(" ");
}

export function analyseOverlap(a: Record_, b: Record_): OverlapReport {
  const A = new Set(tokenize(textOf(a)));
  const B = new Set(tokenize(textOf(b)));
  const shared: string[] = [];
  A.forEach((t) => {
    if (B.has(t)) shared.push(t);
  });
  const generic = shared.filter((t) => GENERIC_TOKENS.has(t)).sort();
  const domain = shared.filter((t) => !DOMAIN_STOP.has(t)).sort();
  const total = generic.length + domain.length;
  return { domain, generic, genericShare: total ? generic.length / total : 0 };
}

/* ============================ business model alignment ============================ */

function jaccard(a: string[] | undefined, b: string[] | undefined): number {
  const A = new Set((a || []).map(norm).filter(Boolean));
  const B = new Set((b || []).map(norm).filter(Boolean));
  if (!A.size || !B.size) return 0;
  let i = 0;
  A.forEach((x) => {
    if (B.has(x)) i++;
  });
  return i / (A.size + B.size - i);
}

/**
 * How similar the two companies are in *how they sell*, independent of what
 * they sell. Two enterprise-software companies where one is self-serve consumer
 * and the other is a committee-approved enterprise sale share a taxonomy label
 * and almost nothing else — the original prompt called this out explicitly and
 * the same rule is applied here.
 */
/**
 * Vertical overlap, compared on words rather than whole strings. Verticals are
 * free text, so "marketing video generation" and "marketing video production"
 * describe the same line of business and an exact-string comparison would score
 * them zero — which is the opposite of what this field exists to capture.
 */
function verticalOverlap(a: string[] | undefined, b: string[] | undefined): number {
  const toks = (xs: string[] | undefined) => {
    const out = new Set<string>();
    for (const x of xs || []) for (const t of tokenize(x)) if (!GENERIC_TOKENS.has(t)) out.add(t);
    return out;
  };
  const A = toks(a);
  const B = toks(b);
  if (!A.size || !B.size) return 0;
  let i = 0;
  A.forEach((t) => {
    if (B.has(t)) i++;
  });
  return i / (A.size + B.size - i);
}

export function businessModelAlignment(a: Record_, b: Record_): number {
  const model = jaccard(a.industryTax?.model, b.industryTax?.model);
  const segment = jaccard(a.customerType?.target, b.customerType?.target);
  const motion = jaccard(a.customerType?.sales, b.customerType?.sales);
  const decision =
    a.customerType?.decision && b.customerType?.decision
      ? norm(a.customerType.decision) === norm(b.customerType.decision)
        ? 1
        : 0
      : 0;
  const parts = [model, segment, motion, decision];
  const known = parts.filter((p) => p > 0).length;
  if (!known) return 0;
  return (model * 0.3 + segment * 0.3 + motion * 0.25 + decision * 0.15) / 1;
}

/* ============================ the reranker ============================ */

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(n)));

/** Rescale a raw cosine into a readable 0-100 band without changing order. */
const band = (sim: number, gain = 1.7) => clamp(Math.min(1, Math.max(0, sim) * gain) * 100);

function topicOverlap(app: Record_, cand: Record_): string[] {
  const want = app.helpVerified ? app.helpWanted || [] : [];
  const offer = (cand.adviseReal?.length ? cand.adviseReal : cand.adviseTopics) || [];
  const set = new Set(offer.map(norm));
  return want.filter((w) => set.has(norm(w)));
}

/**
 * Rerank the candidate pool. Mirrors the shape the console already consumed
 * from the model call: per-candidate axis scores, an overall score, a short
 * pro, a short caveat, and a one-sentence rationale.
 *
 * Scoring order deliberately matches the original instructions:
 *   1. be generous about *inclusion*, strict about *score*
 *   2. never let shared method vocabulary raise the industry axis
 *   3. always state a differing industry in the caveat
 */
export function rerank(
  app: Record_,
  cands: Candidate[],
  emphasis?: string,
  opts?: { limit?: number }
): RerankResult {
  const limit = opts?.limit ?? 14;
  const emphasisTokens = new Set(expand(tokenize(emphasis || "")));

  const scored = cands.map((c) => {
    const cand = c.a;
    const rel = industryRelation(app, cand);
    const overlap = analyseOverlap(app, cand);
    const bm = businessModelAlignment(app, cand);
    const topics = topicOverlap(app, cand);

    // --- Industry axis -----------------------------------------------------
    // Built from taxonomy agreement, not from shared words. The keyword
    // similarity `sectorSim` only nudges it, and only when the relation is
    // already better than "cross".
    // The base is deliberately well below 100 so that sub-category and vertical
    // agreement have room to separate candidates *within* the same industry.
    // An earlier tuning started same-industry at 78 and every one of them
    // saturated at the display cap, which made the ranking unreadable exactly
    // where a reviewer needs it most.
    const relBase: Record<Relation, number> = { same: 62, near: 44, unknown: 26, cross: 12 };
    let industry = relBase[rel];
    const subShare = jaccard(cand.industryTax?.sub, app.industryTax?.sub);
    const vertShare = verticalOverlap(cand.vertical, app.vertical);
    industry += subShare * 18 + vertShare * 16;
    if (rel !== "cross") industry += Math.max(0, c.sectorSim) * 10;
    // Misleading overlap: the two records look alike, but what they share is
    // method vocabulary and the markets do not line up.
    // Threshold tuned against the pairs this rule exists for. A company whose
    // shared vocabulary is ~40% method words and whose market does not line up
    // is the failure case; genuine same-industry pairs sit well below that
    // because they also share a large domain vocabulary. Requiring at least two
    // method words keeps a single incidental "SaaS" from tripping it.
    const misleading = overlap.genericShare >= 0.35 && overlap.generic.length >= 2 && (rel === "cross" || rel === "unknown");
    industry = clamp(industry);

    // --- Remaining axes ----------------------------------------------------
    let solution = band(c.solSim);
    let problem = band(c.probSim);
    const target = clamp(band(c.tarSim) * 0.7 + bm * 100 * 0.3);
    let experience = band(c.expSim, 1.5);
    if (topics.length) experience = clamp(experience + Math.min(20, topics.length * 9));
    if (cand.expReal) experience = clamp(experience + 6);

    // A shared advisory topic is not evidence of a shared market. Without this
    // clamp a generalist mentor floats to the top of every list.
    if (rel === "cross" && topics.length) experience = clamp(Math.min(experience, 62));

    // Method-word overlap inflates the solution and problem axes most, because
    // both descriptions literally contain the same verbs. Discount them by how
    // much of the overlap was method-only.
    if (misleading) {
      const discount = 1 - Math.min(0.35, overlap.genericShare * 0.35);
      solution = clamp(solution * discount);
      problem = clamp(problem * discount);
    }

    // --- Emphasis (the free-text "what matters here" box) ------------------
    let emphasisBoost = 0;
    if (emphasisTokens.size) {
      const candTokens = new Set(expand(tokenize(textOf(cand))));
      let hits = 0;
      emphasisTokens.forEach((t) => {
        if (candTokens.has(t)) hits++;
      });
      emphasisBoost = Math.min(12, (hits / emphasisTokens.size) * 18);
    }

    const bars: Record<Dim, number> = {
      Industry: industry,
      Solution: solution,
      Problem: problem,
      Target: target,
      Experience: experience,
    };

    // --- Overall --------------------------------------------------------
    // Industry carries the most weight, matching the product's stated policy
    // that "is this a mentor from my industry" is the question being answered.
    // The misleading-overlap penalty lands here rather than on the industry axis.
    // Subtracting from an axis that is already near its floor for cross-industry
    // candidates flattens every one of them to the same number, which destroys
    // the ordering *among* them — and that ordering is what tells a reviewer
    // which of the long shots is worth a second look. The multiplier is small
    // for the same reason: the goal is to cancel the inflation the shared
    // vocabulary produced, not to rank the candidate below companies that have
    // no connection to the applicant at all.
    const overall = clamp(
      (industry * 0.36 + solution * 0.18 + problem * 0.18 + target * 0.13 + experience * 0.15 + emphasisBoost) *
        (misleading ? 0.92 : 1)
    );

    const { pros, watch, reason } = explainPair(app, cand, {
      rel,
      overlap,
      topics,
      bm,
      bars,
      misleading,
      subShare,
      vertShare,
    });

    return {
      entry: { id: cand.id, score: overall, bars, pros, watch, reason } as RerankEntry,
      rel,
      overall,
      misleading,
      // Raw surface similarity, before any correction. Used only to identify the
      // closest look-alike below — never to rank.
      surface: Math.max(0, c.solSim) + Math.max(0, c.probSim),
    };
  });

  // Include generously, score strictly: candidates with no explicable contact
  // point at all are dropped; everything else stays in the list at a low score.
  const keep = scored.filter((s) => s.overall > 8 || s.rel === "same" || s.rel === "near");

  // Same-industry candidates get first claim on the list, but at least three
  // slots are held open for strong cross-industry matches.
  const relOrder: Record<Relation, number> = { same: 0, near: 1, unknown: 2, cross: 3 };
  keep.sort((a, b) => {
    const d = relOrder[a.rel] - relOrder[b.rel];
    if (d) return d;
    if (b.overall !== a.overall) return b.overall - a.overall;
    return a.entry.id.localeCompare(b.entry.id); // stable tiebreak — no clock, no randomness
  });

  const related = keep.filter((s) => s.rel === "same" || s.rel === "near");
  const other = keep
    .filter((s) => s.rel !== "same" && s.rel !== "near")
    .sort((a, b) => b.overall - a.overall || a.entry.id.localeCompare(b.entry.id));

  // Surface the closest look-alike explicitly.
  //
  // The candidate that reads most like the applicant while selling into a
  // different market is precisely the one this whole pipeline exists to catch —
  // and once the correction has done its work, it scores low enough to fall off
  // the list entirely. Dropping it silently is the wrong outcome: a reviewer who
  // half-remembers that company will wonder why it is missing and lose trust in
  // the ranking. So one slot is reserved for it, at its corrected score, with the
  // caveat that names the mismatch. Suppression should be visible, not implicit.
  const lookalike = other
    .filter((s) => s.misleading)
    .sort((a, b) => b.surface - a.surface || a.entry.id.localeCompare(b.entry.id))[0];
  const rest = other.filter((s) => s !== lookalike);
  const tail = lookalike ? [lookalike, ...rest] : rest;

  const reserved = Math.min(3, tail.length);
  const chosen = [...related.slice(0, Math.max(0, limit - reserved)), ...tail].slice(0, limit);

  const map: Record<string, RerankEntry> = {};
  for (const s of chosen) map[s.entry.id] = s === lookalike ? { ...s.entry, lookalike: true } : s.entry;
  return { map, usage: null, partial: 0 };
}

/* ============================ explanations ============================ */

interface ExplainCtx {
  rel: Relation;
  overlap: OverlapReport;
  topics: string[];
  bm: number;
  bars: Record<Dim, number>;
  misleading: boolean;
  subShare: number;
  vertShare: number;
}

const list = (xs: string[], n = 2) => xs.slice(0, n).join(", ");

/** Customer segments both companies sell to, phrased for a sentence ("SMB and mid-market"). */
function sharedSegments(a: Record_, b: Record_): string {
  const B = new Set((b.customerType?.target || []).map(norm));
  const shared = (a.customerType?.target || []).filter((t) => B.has(norm(t)));
  const fmt = (t: string) => (t === "SMB" ? t : t.toLowerCase());
  if (!shared.length) return "";
  if (shared.length === 1) return fmt(shared[0]);
  return shared.slice(0, -1).map(fmt).join(", ") + " and " + fmt(shared[shared.length - 1]);
}

function explainPair(app: Record_, cand: Record_, ctx: ExplainCtx): { pros: string; watch: string; reason: string } {
  const { rel, overlap, topics, bars, misleading } = ctx;
  const candVert = (cand.vertical || [])[0];
  const appVert = (app.vertical || [])[0];

  // ---- pro: the single strongest reason to look at this candidate --------
  let pros: string;
  if (rel === "same" && ctx.subShare > 0) pros = `Same market: ${list(cand.industryTax?.sub || [])}`;
  else if (rel === "same") pros = `Same industry: ${cand.industryTax?.major}`;
  else if (rel === "near" && ctx.vertShare > 0) pros = `Adjacent vertical: ${candVert || "shared focus"}`;
  else if (topics.length) pros = `Can advise on ${list(topics)}`;
  else if (bars.Experience >= 60) pros = "Directly relevant operating experience";
  else if (overlap.domain.length) pros = `Shared ground: ${list(overlap.domain)}`;
  else pros = "Partial overlap — reference only";

  // ---- caveat: always name a differing industry --------------------------
  let watch = "";
  if (rel === "cross") {
    watch = misleading
      ? `Different industry — overlap is method words (${list(overlap.generic)})`
      : `Different industry${candVert ? ` — ${candVert}` : ""}`;
  } else if (rel === "unknown") {
    watch = "Industry not classified — verify before requesting";
  } else if (cand.isMockProfile) {
    watch = "Profile unverified — treat scores as provisional";
  } else if (ctx.bm < 0.2 && bars.Target < 45) {
    watch = "Different customer type and sales motion";
  } else if (bars.Experience < 35) {
    watch = "Little directly transferable experience";
  }
  if (cand.isMockProfile && !watch.includes("unverified")) watch = `${watch ? watch + "; " : ""}profile unverified`;

  // ---- rationale: one sentence a reviewer can act on -----------------------
  // This line is shown on the card itself, so it has to say something specific
  // and true. It names what the candidate actually works on, states the buyer
  // overlap only when the customer data supports it, and never claims a
  // similarity the engine did not measure.
  const what = candVert || cand.industryTax?.major || resolveMajor(cand).major || "its own market";
  const appWhat = appVert || app.industryTax?.major || "the applicant's market";
  const segs = sharedSegments(app, cand);
  const advise = topics.length ? `, and can advise on ${list(topics)}` : "";
  let reason: string;
  if (rel === "same" || rel === "near") {
    reason = segs.length
      ? `${cand.company} works on ${what}, selling to the same ${segs} buyers${advise}.`
      : `${cand.company} works on ${what}, in the same market as ${app.company}${advise}.`;
  } else if (misleading) {
    reason = `Reads like a match — both mention ${list(overlap.generic, 3)} — but ${cand.company} works on ${what}, a different market from ${appWhat}.`;
  } else if (rel === "cross") {
    reason = `${cand.company} works on ${what}, a different market from ${appWhat}${topics.length ? `; useful mainly for ${list(topics)}` : ""}.`;
  } else {
    reason = `${cand.company}'s industry could not be compared with ${app.company}'s${topics.length ? `; it can advise on ${list(topics)}` : ""}.`;
  }

  return { pros, watch, reason };
}

/**
 * The per-card "insights" breakdown the console shows behind the Insights tab.
 * Same five axes, one sentence each, empty string where there is nothing
 * honest to say — the original prompt forbade inventing a reason and so does
 * this.
 */
export function insightsFor(app: Record_, cand: Record_, bars?: Partial<Record<Dim, number>>): Record<string, string> {
  const rel = industryRelation(app, cand);
  const overlap = analyseOverlap(app, cand);
  const topics = topicOverlap(app, cand);
  const bm = businessModelAlignment(app, cand);
  const b = bars || {};

  const out: Record<string, string> = {
    Industry: "",
    Solution: "",
    Problem: "",
    Target: "",
    Experience: "",
    watch: "",
  };

  if (rel === "same") {
    out.Industry = `Both classified under ${cand.industryTax?.major}${
      (cand.industryTax?.sub || []).length ? ` · ${list(cand.industryTax?.sub || [])}` : ""
    }.`;
  } else if (rel === "near") {
    out.Industry = `Different major category, but overlapping narrow tags${
      (cand.vertical || []).length ? ` (${list(cand.vertical || [])})` : ""
    }.`;
  } else if (rel === "cross") {
    out.Industry = `${cand.company} operates in ${cand.industryTax?.major || "another market"} — not the applicant's industry.`;
  }

  if ((b.Solution ?? 0) >= 45 && cand.solution) out.Solution = `Comparable approach: ${trimSentence(cand.solution, 110)}`;
  if ((b.Problem ?? 0) >= 45 && cand.problem) out.Problem = `Has worked the same underlying problem: ${trimSentence(cand.problem, 110)}`;
  if (bm >= 0.3 && cand.customerType?.target?.length)
    out.Target = `Sells to ${list(cand.customerType.target)} through ${list(cand.customerType.sales || ["a comparable motion"])}.`;
  if (topics.length) out.Experience = `Offers exactly what was asked for: ${list(topics, 3)}.`;
  else if (cand.expReal) out.Experience = trimSentence(cand.expReal, 130);

  if (rel === "cross") {
    out.watch =
      overlap.genericShare >= 0.35 && overlap.generic.length >= 2
        ? `The words these two share (${list(overlap.generic, 3)}) describe method, not market.`
        : "Different industry — useful as a reference point, not a domain match.";
  } else if (cand.isMockProfile) {
    out.watch = "Profile is placeholder text and has not been verified.";
  }

  return out;
}

function trimSentence(s: string, n: number): string {
  const t = String(s || "").trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(", "));
  return (stop > n * 0.5 ? cut.slice(0, stop) : cut).trim() + "…";
}

/* ============================ local classification & summaries ============================ */

/**
 * Deterministic replacement for the model-backed classifier. Scores every major
 * against the record's text and tags, then picks legal sub-categories under the
 * winner. Returns null when nothing scores — an honest "unclassified" beats a
 * confident wrong answer, because a wrong major feeds straight into the ranking
 * penalty.
 */
export function classifyIndustry(rec: Record_): { industryTax: ReturnType<typeof normalizeIndustryTax>; vertical: string[] } {
  const text = textOf(rec);
  const toks = new Set(tokenize(text));
  const tags = industryTags(rec);

  const votes: Record<string, number> = {};
  for (const t of tags) {
    const hit = TAG_TO_MAJOR[t];
    if (hit) votes[hit] = (votes[hit] || 0) + 3;
  }
  for (const t of toks) {
    const hit = TAG_TO_MAJOR[t];
    if (hit) votes[hit] = (votes[hit] || 0) + 1;
  }
  for (const [major, subs] of Object.entries(INDUSTRY_TAX)) {
    for (const s of subs) {
      const words = tokenize(s);
      if (words.length && words.every((w) => toks.has(w))) votes[major] = (votes[major] || 0) + 2;
    }
  }

  const ranked = Object.entries(votes).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (!ranked.length) return { industryTax: null, vertical: [] };

  const major = ranked[0][0];
  const sub = (INDUSTRY_TAX[major] || [])
    .filter((s) => {
      const words = tokenize(s);
      return words.length > 0 && words.some((w) => toks.has(w));
    })
    .slice(0, 3);
  const tech = INDUSTRY_TECH.filter((t) => tokenize(t).some((w) => toks.has(w))).slice(0, 3);

  return {
    industryTax: normalizeIndustryTax({ major, sub, tech, model: [] }),
    vertical: rec.vertical?.length ? rec.vertical : deriveVertical(rec),
  };
}

function deriveVertical(rec: Record_): string[] {
  const src = String(rec.solution || rec.problem || "");
  const toks = tokenize(src).filter((t) => !GENERIC_TOKENS.has(t));
  return toks.length >= 2 ? [toks.slice(0, 3).join(" ")] : [];
}

/**
 * Deterministic extractive summaries, replacing the model-written ones. Takes
 * the leading sentences of each field and trims to a readable length.
 */
export function summarize(rec: Record_): { problem: string; solution: string; target: string; headline: string } {
  const first = (s: unknown, n: number) => trimSentence(String(s || "").replace(/\s+/g, " "), n);
  const problem = first(rec.problemLong || rec.problemFull || rec.problem, 220);
  const solution = first(rec.solutionLong || rec.solutionFull || rec.solution, 220);
  const target = first(rec.targetLong || rec.targetFull || rec.target, 160);
  const headline = String(rec.oneliner || "").trim() || first(rec.solution, 90);
  return { problem, solution, target, headline };
}
