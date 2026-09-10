/**
 * The demo's data layer.
 *
 * In the original build this was a Postgres client: intake wrote tenders and
 * attachments, screening wrote evaluations, and every screen read them back
 * through SQL. The public demo has no database and no `.env`, so the same
 * surface is served from memory, seeded from the fixtures in `lib/demo-data`.
 *
 * What is shared and what is not follows the original split, because it is the
 * split the product is built around:
 *
 *   shared     tenders · attachments · awards
 *     These come from the source portal. Every workspace sees the same tender
 *     and the same documents, and parsing an attachment is the most expensive
 *     step there is — doing it per workspace would repeat identical work.
 *
 *   per workspace   evaluations · reviews · comments · keywords · documents
 *     "Is this one for us" has a different answer for each company.
 *
 * State lives for as long as the server process does. Restarting `npm run dev`
 * reseeds, and the Reset button does the same thing without a restart. That is
 * a deliberate limit of a demo with no database, not an oversight.
 */

import { extractFromBytes, extOf, type ExtractResult } from "@/lib/attachments";
import { brand } from "@/lib/brand";
import { buildDocument } from "@/lib/doc-gen";
import { DEFAULT_TENANT_ID } from "@/lib/documents";
import {
  DEFAULT_KEYWORDS,
  matchedKeywords,
  setActiveKeywords,
  type Keyword,
} from "@/lib/keywords";
import { getPreset, type PresetId } from "@/lib/presets";
import { defaultReviewDue } from "@/lib/scoring";
import { screenNotice } from "@/lib/screening";
import { DEFAULT_SCORING, type TenantScoring } from "@/lib/tenant-scoring";
import {
  AWARD_FIXTURES,
  NOTICE_FIXTURES,
  type DocFixture,
  type NoticeFixture,
} from "@/lib/demo-data/notices";
import { COMMENT_FIXTURES, COMPANY_FIXTURES } from "@/lib/demo-data/companies";
import type {
  AttachmentRow,
  AuditRow,
  AwardRow,
  CommentRow,
  DashboardRow,
  EvaluationInput,
  ListOptions,
  NoticeRow,
  RunLog,
} from "@/lib/types";

export { DEFAULT_TENANT_ID };

/* ── Workspaces ───────────────────────────────────────────────────────── */

export type TenantStatus = "onboarding" | "active" | "suspended";

export type Tenant = {
  id: string;
  name: string;
  status: TenantStatus;
  preset: PresetId;
  /** Track record. Empty means the track-record criterion is not scored. */
  profileMd: string | null;
  /** Scoring rubric. Empty falls back to `criteria/criteria.md` for the operator. */
  criteriaMd: string | null;
  onboardedAt: string | null;
  createdAt: string;
  scoring: TenantScoring;
  /**
   * What this company does, as opposed to what it has delivered.
   * The profile answers "what have they done" and feeds track record; the
   * business plan answers "what are they" and feeds the matching screen.
   */
  businessPlanMd: string | null;
  sectors: string[];
};

export type ReviewRow = {
  noticeId: string;
  reviewDue: string | null;
  orgType: string | null;
  status: string;
  proposalResult: string | null;
  memo: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  overrideReason: string | null;
  /**
   * The flag text a person signed off on, or null if they never did.
   *
   * The acknowledgement lives on the review rather than on the evaluation
   * because screening is recomputed from scratch on every run — storing it
   * there meant a re-screen silently resurrected a flag someone had already
   * cleared, so the list and the history disagreed.
   *
   * Keeping the *text* rather than a boolean means a genuinely new concern —
   * a freshly uploaded document that changes what is unverified — raises the
   * flag again, while an unchanged one stays cleared.
   */
  acknowledgedReason: string | null;
};

export type Recommendation = {
  tenantId: string;
  noticeId: string;
  sentAt: string;
  sentBy: string | null;
};

type StoredAttachment = AttachmentRow & { data: Uint8Array | null };

type State = {
  notices: Map<string, NoticeRow>;
  attachments: Map<string, StoredAttachment[]>;
  evaluations: Map<string, Map<string, EvaluationInput>>;
  reviews: Map<string, Map<string, ReviewRow>>;
  comments: CommentRow[];
  audit: AuditRow[];
  keywords: Map<string, Keyword[]>;
  tenants: Map<string, Tenant>;
  awards: AwardRow[];
  recommendations: Map<string, Recommendation>;
  runs: RunLog[];
  /** Fixture indexes not yet ingested — the simulated feed backlog. */
  backlog: number[];
  nextCommentId: number;
  nextAuditId: number;
  nextRunId: number;
};

/**
 * Kept on `globalThis` so a hot reload in development does not silently discard
 * the reviewer decisions made a moment ago.
 */
const GLOBAL_KEY = "__bidsight_store__";
type Holder = { state: State | null; seeding: Promise<void> | null };
const holder: Holder = ((globalThis as Record<string, unknown>)[GLOBAL_KEY] as Holder) ?? {
  state: null,
  seeding: null,
};
(globalThis as Record<string, unknown>)[GLOBAL_KEY] = holder;

/** How many fixtures are already in the system before the first manual run. */
const INITIALLY_INGESTED = 10;

/** The demo's stand-in for a signed-in reviewer. */
export const DEMO_USER = {
  email: "you@example.test",
  name: "Demo Reviewer",
};

function iso(daysFromNow: number, hour = 18): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

function emptyState(): State {
  return {
    notices: new Map(),
    attachments: new Map(),
    evaluations: new Map(),
    reviews: new Map(),
    comments: [],
    audit: [],
    keywords: new Map(),
    tenants: new Map(),
    awards: [],
    recommendations: new Map(),
    runs: [],
    backlog: [],
    nextCommentId: 1,
    nextAuditId: 1,
    nextRunId: 1,
  };
}

/* ── Seeding ──────────────────────────────────────────────────────────── */

function fixtureToNotice(f: NoticeFixture): NoticeRow {
  return {
    id: f.id,
    kind: "Services",
    title: f.title,
    notice_institution: f.agency,
    demand_institution: f.demandAgency ?? f.agency,
    noticed_at: iso(-f.noticedDaysAgo, 9),
    closes_at: iso(f.closesInDays),
    opens_at: iso(f.opensInDays, 10),
    bid_method: f.bidMethod,
    contract_method: f.contractMethod,
    estimated_price: f.estimatedPrice,
    budget_amount: f.budget,
    detail_url: `${brand.portalUrl}/tenders/${f.id}`,
    collected_via: (f.collectedVia ?? ["Date sweep"]).join("|"),
    raw: {
      reference: f.id,
      title: f.title,
      buyingAuthority: f.agency,
      endUser: f.demandAgency ?? f.agency,
      procurementCategory: f.category,
      orgType: f.orgType,
      allocatedBudget: String(f.budget),
      estimatedPrice: String(f.estimatedPrice),
      awardMethod: f.contractMethod,
      submissionMethod: f.bidMethod,
    },
  };
}

/**
 * Turn a fixture document into bytes, then read it back with the real
 * extractor. The two branches are kept apart on purpose — an attachment is
 * either genuinely parsed or explicitly simulated, and the UI shows which.
 */
async function materialiseDoc(
  noticeId: string,
  doc: DocFixture,
): Promise<StoredAttachment> {
  const url = `/api/attachments/${encodeURIComponent(noticeId)}/${encodeURIComponent(doc.name)}`;
  const ext = extOf(doc.name);

  if (doc.simulated) {
    return {
      notice_id: noticeId,
      name: doc.name,
      url,
      ext,
      bytes: 0,
      text: doc.body.join("\n"),
      parsed: false,
      note:
        "Simulated extraction — the legacy .hwp binary format cannot be generated in this demo, " +
        "so this text was written by hand rather than parsed. Treat any finding from it as illustrative.",
      origin: "simulated",
      data: null,
    };
  }

  const data = await buildDocument(doc.format, doc.body, doc.entries);
  if (!data) {
    return {
      notice_id: noticeId,
      name: doc.name,
      url,
      ext,
      bytes: 0,
      text: "",
      parsed: false,
      note: `No generator for .${ext} in this demo`,
      origin: "simulated",
      data: null,
    };
  }

  const results = await extractFromBytes({ name: doc.name, url }, data);
  // A ZIP yields one result per readable entry; the first is the one the
  // document list shows, and the rest are folded into its text.
  const primary = results[0];
  const text = results.map((r) => r.text).filter(Boolean).join("\n\n");

  return {
    notice_id: noticeId,
    name: doc.name,
    url,
    ext,
    bytes: data.byteLength,
    text,
    parsed: results.some((r) => r.parsed),
    note:
      doc.format === "zip"
        ? `Archive — read ${results.filter((r) => r.parsed).length} of ${results.length} packed document(s): ${results.map((r) => r.name).join(", ")}`
        : (primary?.note ?? ""),
    origin: "seeded",
    data,
  };
}

function toExtractResults(rows: StoredAttachment[]): ExtractResult[] {
  return rows.map((a) => ({
    name: a.name,
    url: a.url,
    ext: a.ext ?? "",
    bytes: a.bytes,
    text: a.text ?? "",
    parsed: a.parsed,
    note: a.note ?? "",
  }));
}

/** Fictional reviewer decisions, so history and reporting are not empty. */
const SEEDED_REVIEWS: Record<
  string,
  Partial<ReviewRow> & { auditNote?: string; overrideOf?: string }
> = {
  "MEA-2026-00412": {
    status: "go",
    proposalResult: "Proposal in preparation",
    memo: "Reusing the cohort 7 delivery plan. Investor panel needs naming before submission.",
    reviewedBy: "R. Okafor",
  },
  "HIF-2026-00187": {
    status: "go",
    proposalResult: "Contract stage",
    memo: "Third year running. Pricing held flat.",
    reviewedBy: "R. Okafor",
  },
  "BEI-2026-00305": {
    status: "skip",
    memo: "Headline value is misleading and residency is full-time. Passing.",
    reviewedBy: "J. Lindqvist",
  },
  "KMF-2026-00077": {
    status: "skip",
    memo: "Co-investment obligation. Automatic exclusion.",
    reviewedBy: "J. Lindqvist",
  },
  "SDA-2026-00219": {
    status: "skip",
    memo: "Screener excluded it as marketing-comms and that is right — video production only.",
    reviewedBy: "S. Marchetti",
  },
  "LCC-2026-00644": {
    status: "skip",
    memo: "Building maintenance. The word 'startup' is in the campus name, not the work.",
    reviewedBy: "S. Marchetti",
    overrideReason:
      "Confirmed the screener's exclusion after reading the bill of quantities — plant replacement, not programme delivery.",
  },
  "TVE-2026-00098": {
    status: "pending",
    memo: "Legacy attachment could not be parsed. Asked the hub for a PDF copy.",
    reviewedBy: "S. Marchetti",
  },
  "MEA-2025-00961": {
    status: "go",
    proposalResult: "Won",
    memo: "Delivered. Outcome report published.",
    reviewedBy: "R. Okafor",
  },
};

async function ingestFixture(state: State, index: number): Promise<string> {
  const f = NOTICE_FIXTURES[index];
  const notice = fixtureToNotice(f);
  state.notices.set(notice.id, notice);

  const docs: StoredAttachment[] = [];
  for (const d of f.docs) docs.push(await materialiseDoc(notice.id, d));
  state.attachments.set(notice.id, docs);

  return notice.id;
}

/** Screen one tender for one workspace and store the result. */
function evaluateInto(state: State, tenantId: string, noticeId: string) {
  const notice = state.notices.get(noticeId);
  if (!notice) return;
  const tenant = state.tenants.get(tenantId);
  const attachments = toExtractResults(state.attachments.get(noticeId) ?? []);

  const result = screenNotice(notice, attachments, {
    tenant: tenant
      ? {
          id: tenant.id,
          name: tenant.name,
          preset: tenant.preset,
          criteriaMd: tenant.criteriaMd,
          profileMd: tenant.profileMd,
          scoring: tenant.scoring,
        }
      : undefined,
  });

  const evaluation: EvaluationInput = {
    noticeId,
    relevant: result.verdict.relevant,
    orgType: result.verdict.orgType,
    projectPeriod: result.verdict.projectPeriod,
    kpiIssue: result.verdict.kpiIssue,
    notes: result.verdict.notes,
    budgetEstimate: result.verdict.budgetEstimate || null,
    laborRatioHigh:
      result.verdict.laborRatio === "unknown" ? null : result.verdict.laborRatio === "high",
    staffCount: result.verdict.staffCountStated ? result.verdict.staffCount : null,
    scores: result.scores,
    total: result.total,
    maxPossible: result.maxPossible,
    summary: result.verdict.summary,
    recommendation: result.verdict.recommendation,
    rationale: result.rationale,
    model: "local-rules",
    needsReview: result.verdict.needsReview,
    needsReviewReason: result.verdict.needsReviewReason,
    evaluatedAt: new Date().toISOString(),
  };

  let byTenant = state.evaluations.get(tenantId);
  if (!byTenant) {
    byTenant = new Map();
    state.evaluations.set(tenantId, byTenant);
  }
  byTenant.set(noticeId, evaluation);

  // Every workspace gets a review row so the reviewer controls have something
  // to write to from the first render.
  let reviews = state.reviews.get(tenantId);
  if (!reviews) {
    reviews = new Map();
    state.reviews.set(tenantId, reviews);
  }
  if (!reviews.has(noticeId)) {
    reviews.set(noticeId, {
      noticeId,
      reviewDue: defaultReviewDue(notice.closes_at),
      orgType: result.verdict.orgType,
      status: "pending",
      proposalResult: null,
      memo: null,
      reviewedBy: null,
      reviewedAt: null,
      overrideReason: null,
      acknowledgedReason: null,
    });
  }
}

function pushAudit(state: State, noticeId: string, actor: string, action: string, detail: string) {
  state.audit.push({
    id: state.nextAuditId++,
    notice_id: noticeId,
    at: new Date().toISOString(),
    actor,
    action,
    detail,
  });
}

async function seed(): Promise<State> {
  const state = emptyState();

  // Workspaces — the operator first, then the fictional portfolio companies.
  state.tenants.set(DEFAULT_TENANT_ID, {
    id: DEFAULT_TENANT_ID,
    name: brand.operator,
    status: "active",
    preset: "accelerator",
    profileMd: null, // falls back to criteria/company-profile.md
    criteriaMd: null, // falls back to criteria/criteria.md
    onboardedAt: iso(-400, 9),
    createdAt: iso(-420, 9),
    scoring: DEFAULT_SCORING,
    businessPlanMd: null,
    sectors: [],
  });

  for (const c of COMPANY_FIXTURES) {
    state.tenants.set(c.id, {
      id: c.id,
      name: c.name,
      status: c.status,
      preset: c.preset,
      profileMd: c.profile || null,
      criteriaMd: null,
      onboardedAt: c.onboardedDaysAgo === null ? null : iso(-c.onboardedDaysAgo, 9),
      createdAt: iso(-c.createdDaysAgo, 9),
      scoring: DEFAULT_SCORING,
      businessPlanMd: c.businessPlan,
      sectors: c.sectors,
    });
    state.keywords.set(c.id, getPreset(c.preset).keywords.map((k) => ({ ...k })));
  }

  state.keywords.set(DEFAULT_TENANT_ID, DEFAULT_KEYWORDS.map((k) => ({ ...k })));
  setActiveKeywords(state.keywords.get(DEFAULT_TENANT_ID)!);

  // Intake: part of the feed is already in, the rest waits for a manual run so
  // the intake step stays visible.
  for (let i = 0; i < NOTICE_FIXTURES.length; i++) {
    if (i < INITIALLY_INGESTED) await ingestFixture(state, i);
    else state.backlog.push(i);
  }

  for (const id of state.notices.keys()) evaluateInto(state, DEFAULT_TENANT_ID, id);

  // Reviewer decisions and their audit trail.
  const reviews = state.reviews.get(DEFAULT_TENANT_ID)!;
  for (const [noticeId, patch] of Object.entries(SEEDED_REVIEWS)) {
    const row = reviews.get(noticeId);
    if (!row) continue;
    Object.assign(row, patch, { reviewedAt: iso(-2, 11) });
    pushAudit(
      state,
      noticeId,
      patch.reviewedBy ?? "Demo Reviewer",
      patch.status === "go" ? "Marked as go" : patch.status === "skip" ? "Marked as skip" : "Reviewed",
      patch.overrideReason ?? patch.memo ?? "Decision recorded",
    );
  }

  for (const c of COMMENT_FIXTURES) {
    if (!state.notices.has(c.noticeId)) continue;
    const at = new Date(Date.now() - c.minutesAgo * 60_000).toISOString();
    state.comments.push({
      id: state.nextCommentId++,
      notice_id: c.noticeId,
      author: c.author,
      author_name: c.authorName,
      stance: c.stance,
      body: c.body,
      created_at: at,
      updated_at: null,
    });
  }

  state.awards = AWARD_FIXTURES.map((a) => ({
    notice_id: a.noticeId,
    title: a.title,
    company: a.company,
    amount: a.amount,
    opened_at: iso(-a.openedDaysAgo, 11),
  }));

  state.runs.push({
    id: state.nextRunId++,
    at: iso(-1, 3),
    fetched: INITIALLY_INGESTED,
    attached: INITIALLY_INGESTED,
    evaluated: INITIALLY_INGESTED,
    failed: 0,
    note: "Seeded intake run",
  });

  return state;
}

/** Every public function waits on this. Seeding runs once. */
async function ready(): Promise<State> {
  if (holder.state) return holder.state;
  if (!holder.seeding) {
    holder.seeding = seed().then((s) => {
      holder.state = s;
    });
  }
  await holder.seeding;
  return holder.state!;
}

/** Reset Demo — throw the state away and rebuild it from the fixtures. */
export async function resetDemo(): Promise<void> {
  holder.state = null;
  holder.seeding = null;
  await ready();
}

/* ── Workspaces ───────────────────────────────────────────────────────── */

export function fallbackTenant(id = DEFAULT_TENANT_ID): Tenant {
  return {
    id,
    name: brand.operator,
    status: "active",
    preset: "accelerator",
    profileMd: null,
    criteriaMd: null,
    onboardedAt: null,
    createdAt: new Date().toISOString(),
    scoring: DEFAULT_SCORING,
    businessPlanMd: null,
    sectors: [],
  };
}

export async function getTenant(id: string): Promise<Tenant | null> {
  return (await ready()).tenants.get(id) ?? null;
}

export async function listTenants(): Promise<Tenant[]> {
  return [...(await ready()).tenants.values()].sort((a, b) => {
    if (a.id === DEFAULT_TENANT_ID) return -1;
    if (b.id === DEFAULT_TENANT_ID) return 1;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export async function createTenant(t: {
  id: string;
  name: string;
  preset: PresetId;
}): Promise<Tenant> {
  const s = await ready();
  if (s.tenants.has(t.id)) throw new Error(`Workspace id already exists: ${t.id}`);
  const tenant: Tenant = {
    id: t.id,
    name: t.name,
    status: "onboarding",
    preset: t.preset,
    profileMd: null,
    criteriaMd: null,
    onboardedAt: null,
    createdAt: new Date().toISOString(),
    scoring: DEFAULT_SCORING,
    businessPlanMd: null,
    sectors: [],
  };
  s.tenants.set(t.id, tenant);
  s.keywords.set(t.id, getPreset(t.preset).keywords.map((k) => ({ ...k })));
  return tenant;
}

export async function updateTenant(
  id: string,
  patch: Partial<Omit<Tenant, "id" | "createdAt">>,
): Promise<Tenant | null> {
  const s = await ready();
  const t = s.tenants.get(id);
  if (!t) return null;
  Object.assign(t, patch);
  return t;
}

/**
 * Delete a workspace — not reversible.
 *
 * Its evaluations, reviews, comments and keywords go with it. Leaving them
 * behind would keep orphaned rows in the counts, and recreating the same id
 * later would resurrect somebody else's old scores and notes.
 *
 * The operating workspace cannot be deleted. Tenders and attachments are left
 * alone: those are shared.
 */
export async function deleteTenant(id: string): Promise<{ deleted: Record<string, number> }> {
  if (id === DEFAULT_TENANT_ID) throw new Error("The operating workspace cannot be deleted");
  const s = await ready();
  if (!s.tenants.has(id)) throw new Error("No such workspace");

  const deleted = {
    evaluations: s.evaluations.get(id)?.size ?? 0,
    reviews: s.reviews.get(id)?.size ?? 0,
    keywords: s.keywords.get(id)?.length ?? 0,
    recommendations: 0,
  };
  for (const key of [...s.recommendations.keys()]) {
    if (key.startsWith(`${id} `)) {
      s.recommendations.delete(key);
      deleted.recommendations++;
    }
  }
  s.evaluations.delete(id);
  s.reviews.delete(id);
  s.keywords.delete(id);
  s.tenants.delete(id);
  return { deleted };
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/* ── Tenders ──────────────────────────────────────────────────────────── */

export async function getAttachments(noticeId: string): Promise<AttachmentRow[]> {
  const rows = (await ready()).attachments.get(noticeId) ?? [];
  // The bytes stay on the server — callers get the metadata and the text.
  return rows.map((r) => ({
    notice_id: r.notice_id,
    name: r.name,
    url: r.url,
    ext: r.ext,
    bytes: r.bytes,
    text: r.text,
    parsed: r.parsed,
    note: r.note,
    origin: r.origin,
  }));
}

/** Bytes for one attachment, for download or re-parsing. Null when simulated. */
export async function getAttachmentBytes(
  noticeId: string,
  name: string,
): Promise<{ data: Uint8Array; ext: string } | null> {
  const rows = (await ready()).attachments.get(noticeId) ?? [];
  const hit = rows.find((r) => r.name === name);
  if (!hit?.data) return null;
  return { data: hit.data, ext: hit.ext ?? "" };
}

/**
 * Register a file the viewer uploaded against a tender, parse it locally, and
 * re-screen. This is the same code path a portal attachment goes through.
 */
export async function addUploadedAttachment(
  tenantId: string,
  noticeId: string,
  name: string,
  data: Uint8Array,
): Promise<{ result: ExtractResult; rescreened: boolean }> {
  const s = await ready();
  const url = `/api/attachments/${encodeURIComponent(noticeId)}/${encodeURIComponent(name)}`;
  const [result] = await extractFromBytes({ name, url }, data);

  const list = s.attachments.get(noticeId);
  if (!list) return { result, rescreened: false };

  // Replace an entry with the same name so repeated uploads do not stack up.
  const existing = list.findIndex((a) => a.name === name);
  const row: StoredAttachment = {
    notice_id: noticeId,
    name,
    url,
    ext: result.ext,
    bytes: data.byteLength,
    text: result.text,
    parsed: result.parsed,
    note: result.note,
    origin: "uploaded",
    data,
  };
  if (existing >= 0) list[existing] = row;
  else list.push(row);

  evaluateInto(s, tenantId, noticeId);
  pushAudit(
    s,
    noticeId,
    DEMO_USER.name,
    "Document uploaded",
    `${name} — ${result.parsed ? "parsed locally" : `not parsed (${result.note || "no text"})`}; tender re-screened`,
  );
  return { result, rescreened: true };
}

/* ── Dashboard ────────────────────────────────────────────────────────── */

function toDashboardRow(
  s: State,
  tenantId: string,
  notice: NoticeRow,
): DashboardRow {
  const evaluation = s.evaluations.get(tenantId)?.get(notice.id) ?? null;
  const review = s.reviews.get(tenantId)?.get(notice.id) ?? null;
  const docs = s.attachments.get(notice.id) ?? [];

  return {
    id: notice.id,
    kind: notice.kind,
    title: notice.title,
    notice_institution: notice.notice_institution,
    demand_institution: notice.demand_institution,
    closes_at: notice.closes_at,
    noticed_at: notice.noticed_at,
    opens_at: notice.opens_at,
    bid_method: notice.bid_method,
    contract_method: notice.contract_method,
    detail_url: notice.detail_url,
    estimated_price: notice.estimated_price,
    budget_amount: notice.budget_amount,
    collected_via: notice.collected_via,
    matched_keywords: matchedKeywords(notice.title),
    relevant: evaluation?.relevant ?? null,
    org_type: evaluation?.orgType ?? null,
    project_period: evaluation?.projectPeriod ?? null,
    kpi_issue: evaluation?.kpiIssue ?? null,
    notes: evaluation?.notes ?? null,
    budget_estimate: evaluation?.budgetEstimate ?? null,
    staff_count: evaluation?.staffCount ?? null,
    score_deadline: evaluation?.scores.deadline ?? null,
    score_budget: evaluation?.scores.budget ?? null,
    score_staff: evaluation?.scores.staff ?? null,
    score_onsite: evaluation?.scores.onsite ?? null,
    score_track: evaluation?.scores.trackRecord ?? null,
    score_overall: evaluation?.scores.overall ?? null,
    total: evaluation?.total ?? null,
    max_possible: evaluation?.maxPossible ?? null,
    summary: evaluation?.summary ?? null,
    recommendation: evaluation?.recommendation ?? null,
    rationale: evaluation?.rationale ?? null,
    // Flagged *and* not signed off. Screening recomputes the flag every run, so
    // the acknowledgement has to be applied here rather than baked into it.
    needs_review: evaluation
      ? evaluation.needsReview && review?.acknowledgedReason !== evaluation.needsReviewReason
      : null,
    needs_review_reason: evaluation?.needsReviewReason ?? null,
    evaluated_at: evaluation?.evaluatedAt ?? null,
    review_due: review?.reviewDue ?? null,
    review_org_type: review?.orgType ?? null,
    status: review?.status ?? "pending",
    proposal_result: review?.proposalResult ?? null,
    memo: review?.memo ?? null,
    reviewed_by: review?.reviewedBy ?? null,
    reviewed_at: review?.reviewedAt ?? null,
    override_reason: review?.overrideReason ?? null,
    attachment_count: docs.length,
    attachment_parsed: docs.filter((d) => d.parsed).length,
    attachment_names: docs.length ? docs.map((d) => d.name).join("|") : "(no attachments)",
    attachment_docs: docs.map((d) => ({
      name: d.name,
      url: d.url,
      parsed: d.parsed,
      origin: d.origin,
      ext: d.ext ?? "",
    })),
  };
}

/** The same filters the original list query applied, in the same order. */
export async function listDashboard(
  tenantId: string,
  opts: ListOptions = {},
): Promise<DashboardRow[]> {
  const s = await ready();
  const now = new Date().toISOString();
  let rows = [...s.notices.values()].map((n) => toDashboardRow(s, tenantId, n));

  if (opts.onlyRelevant) rows = rows.filter((r) => r.relevant);
  if (!opts.includeExpired) rows = rows.filter((r) => !r.closes_at || r.closes_at >= now);
  if (opts.minTotal !== undefined && opts.minTotal > 0) {
    rows = rows.filter((r) => (r.total ?? 0) >= opts.minTotal!);
  }
  if (opts.needsReview) rows = rows.filter((r) => r.needs_review);
  if (opts.search) {
    const q = opts.search.toLowerCase();
    rows = rows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        (r.notice_institution ?? "").toLowerCase().includes(q) ||
        (r.demand_institution ?? "").toLowerCase().includes(q),
    );
  }
  if (opts.status) rows = rows.filter((r) => (r.status ?? "pending") === opts.status);

  return rows.sort((a, b) => {
    const pa = a.total !== null && a.max_possible ? a.total / a.max_possible : -1;
    const pb = b.total !== null && b.max_possible ? b.total / b.max_possible : -1;
    return pb - pa;
  });
}

/** Open tenders, workspace-independent — what the matching screen ranks against. */
export async function listOpenNotices(limit = 200): Promise<NoticeRow[]> {
  const s = await ready();
  const now = new Date().toISOString();
  return [...s.notices.values()]
    .filter((n) => !n.closes_at || n.closes_at > now)
    .sort((a, b) => (a.closes_at ?? "").localeCompare(b.closes_at ?? ""))
    .slice(0, limit);
}

/** Parsed attachment text per tender, so matching can look past the title. */
export async function listNoticeExcerpts(ids: string[]): Promise<Map<string, string>> {
  const s = await ready();
  const out = new Map<string, string>();
  for (const id of ids) {
    const text = (s.attachments.get(id) ?? [])
      .filter((a) => a.parsed)
      .map((a) => a.text ?? "")
      .join("\n")
      .slice(0, 12_000);
    if (text) out.set(id, text);
  }
  return out;
}

/* ── Reviewer actions ─────────────────────────────────────────────────── */

export async function upsertReview(
  tenantId: string,
  patch: {
    noticeId: string;
    status?: string;
    proposalResult?: string | null;
    orgType?: string | null;
    reviewDue?: string | null;
    memo?: string | null;
    overrideReason?: string | null;
    actor?: string;
  },
): Promise<ReviewRow> {
  const s = await ready();
  let reviews = s.reviews.get(tenantId);
  if (!reviews) {
    reviews = new Map();
    s.reviews.set(tenantId, reviews);
  }
  const notice = s.notices.get(patch.noticeId);
  const row: ReviewRow = reviews.get(patch.noticeId) ?? {
    noticeId: patch.noticeId,
    reviewDue: defaultReviewDue(notice?.closes_at ?? null),
    orgType: null,
    status: "pending",
    proposalResult: null,
    memo: null,
    reviewedBy: null,
    reviewedAt: null,
    overrideReason: null,
    acknowledgedReason: null,
  };

  const actor = patch.actor ?? DEMO_USER.name;
  const changes: string[] = [];
  if (patch.status !== undefined && patch.status !== row.status) {
    changes.push(`status ${row.status} → ${patch.status}`);
    row.status = patch.status;
  }
  if (patch.proposalResult !== undefined && patch.proposalResult !== row.proposalResult) {
    changes.push(`outcome → ${patch.proposalResult || "cleared"}`);
    row.proposalResult = patch.proposalResult;
  }
  if (patch.memo !== undefined && patch.memo !== row.memo) {
    changes.push("note updated");
    row.memo = patch.memo;
  }
  if (patch.overrideReason !== undefined && patch.overrideReason !== row.overrideReason) {
    changes.push("override recorded");
    row.overrideReason = patch.overrideReason;
  }
  if (patch.orgType !== undefined) row.orgType = patch.orgType;
  if (patch.reviewDue !== undefined) row.reviewDue = patch.reviewDue;

  if (changes.length > 0) {
    row.reviewedBy = actor;
    row.reviewedAt = new Date().toISOString();
    pushAudit(s, patch.noticeId, actor, "Review updated", changes.join("; "));
  }

  reviews.set(patch.noticeId, row);
  return row;
}

/**
 * Clear the screener's review flag once a person has looked.
 * The flag is what the "needs review" filter counts, so acknowledging it has to
 * be an explicit action rather than a side effect of opening the row.
 */
export async function acknowledgeReview(
  tenantId: string,
  noticeId: string,
  actor = DEMO_USER.name,
): Promise<boolean> {
  const s = await ready();
  const evaluation = s.evaluations.get(tenantId)?.get(noticeId);
  const review = s.reviews.get(tenantId)?.get(noticeId);
  if (!evaluation?.needsReview || !review) return false;
  if (review.acknowledgedReason === evaluation.needsReviewReason) return false;
  review.acknowledgedReason = evaluation.needsReviewReason;
  pushAudit(s, noticeId, actor, "Review flag cleared", "Screener's review flag acknowledged");
  return true;
}

export async function listAudit(noticeId: string): Promise<AuditRow[]> {
  const s = await ready();
  return s.audit.filter((a) => a.notice_id === noticeId).sort((a, b) => a.at.localeCompare(b.at));
}

/* ── Comments ─────────────────────────────────────────────────────────── */

export async function listComments(noticeIds: string[]): Promise<CommentRow[]> {
  if (noticeIds.length === 0) return [];
  const s = await ready();
  const set = new Set(noticeIds);
  return s.comments
    .filter((c) => set.has(c.notice_id))
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function addComment(c: {
  noticeId: string;
  author: string;
  authorName: string;
  stance: string;
  body: string;
}): Promise<CommentRow> {
  const s = await ready();
  const row: CommentRow = {
    id: s.nextCommentId++,
    notice_id: c.noticeId,
    author: c.author,
    author_name: c.authorName,
    stance: c.stance,
    body: c.body,
    created_at: new Date().toISOString(),
    updated_at: null,
  };
  s.comments.push(row);
  pushAudit(s, c.noticeId, c.authorName, "Comment added", `${c.stance}: ${c.body.slice(0, 80)}`);
  return row;
}

export async function deleteComment(id: number, author: string): Promise<boolean> {
  const s = await ready();
  const i = s.comments.findIndex((c) => c.id === id && c.author === author);
  if (i < 0) return false;
  s.comments.splice(i, 1);
  return true;
}

/* ── Keywords ─────────────────────────────────────────────────────────── */

export type KeywordWithStats = Keyword & {
  createdAt: string;
  createdBy: string | null;
  /** How many open tenders this keyword currently matches. */
  liveCount: number;
};

export async function loadActiveKeywords(tenantId: string): Promise<Keyword[]> {
  const s = await ready();
  const list = s.keywords.get(tenantId) ?? DEFAULT_KEYWORDS;
  setActiveKeywords(list);
  return list;
}

export async function loadKeywordsByTenant(): Promise<Map<string, Keyword[]>> {
  const s = await ready();
  return new Map(s.keywords);
}

export async function listKeywordsWithStats(tenantId: string): Promise<KeywordWithStats[]> {
  const s = await ready();
  const list = s.keywords.get(tenantId) ?? DEFAULT_KEYWORDS;
  const now = new Date().toISOString();
  const open = [...s.notices.values()].filter((n) => !n.closes_at || n.closes_at >= now);

  // Count against this keyword alone rather than the active set, so the number
  // answers "is this word doing any work".
  return list.map((k) => {
    const forms = [k.term, ...k.aliases].map((f) => f.toLowerCase().replace(/[\s-]+/g, ""));
    const liveCount = open.filter((n) => {
      const hay = n.title.toLowerCase().replace(/[\s-]+/g, "");
      return forms.some((f) => f && hay.includes(f));
    }).length;
    return { ...k, createdAt: "", createdBy: null, liveCount };
  });
}

export async function upsertKeyword(
  tenantId: string,
  k: { term: string; tier: Keyword["tier"]; aliases: string[]; enabled?: boolean },
): Promise<void> {
  const s = await ready();
  const list = s.keywords.get(tenantId) ?? DEFAULT_KEYWORDS.map((x) => ({ ...x }));
  const i = list.findIndex((x) => x.term.toLowerCase() === k.term.toLowerCase());
  const row: Keyword = {
    term: k.term,
    tier: k.tier,
    aliases: k.aliases,
    enabled: k.enabled ?? true,
  };
  if (i >= 0) list[i] = row;
  else list.push(row);
  s.keywords.set(tenantId, list);
  if (tenantId === DEFAULT_TENANT_ID) setActiveKeywords(list);
}

export async function setKeywordEnabled(
  tenantId: string,
  term: string,
  enabled: boolean,
): Promise<boolean> {
  const s = await ready();
  const list = s.keywords.get(tenantId);
  const hit = list?.find((k) => k.term === term);
  if (!hit) return false;
  hit.enabled = enabled;
  if (tenantId === DEFAULT_TENANT_ID) setActiveKeywords(list!);
  return true;
}

export async function deleteKeyword(tenantId: string, term: string): Promise<boolean> {
  const s = await ready();
  const list = s.keywords.get(tenantId);
  if (!list) return false;
  const i = list.findIndex((k) => k.term === term);
  if (i < 0) return false;
  list.splice(i, 1);
  if (tenantId === DEFAULT_TENANT_ID) setActiveKeywords(list);
  return true;
}

/* ── Awards and calibration ───────────────────────────────────────────── */

export async function listAwards(): Promise<AwardRow[]> {
  return (await ready()).awards;
}

/* ── Recommendations (hand-off record) ────────────────────────────────── */

export const sentKey = (tenantId: string, noticeId: string) => `${tenantId} ${noticeId}`;

export async function listSent(): Promise<Map<string, Recommendation>> {
  return (await ready()).recommendations;
}

export async function markSent(
  tenantId: string,
  noticeIds: string[],
  sentBy: string | null,
): Promise<number> {
  const s = await ready();
  const now = new Date().toISOString();
  for (const noticeId of noticeIds) {
    s.recommendations.set(sentKey(tenantId, noticeId), { tenantId, noticeId, sentAt: now, sentBy });
    pushAudit(
      s,
      noticeId,
      sentBy ?? DEMO_USER.name,
      "Handed off",
      `Sent to ${s.tenants.get(tenantId)?.name ?? tenantId} (simulated — nothing leaves this machine)`,
    );
  }
  return noticeIds.length;
}

export async function unmarkSent(tenantId: string, noticeIds: string[]): Promise<number> {
  const s = await ready();
  let n = 0;
  for (const noticeId of noticeIds) {
    if (s.recommendations.delete(sentKey(tenantId, noticeId))) n++;
  }
  return n;
}

/* ── Intake run (simulated) ───────────────────────────────────────────── */

export async function lastRuns(limit = 5): Promise<RunLog[]> {
  const s = await ready();
  return [...s.runs].reverse().slice(0, limit);
}

/**
 * Simulated intake.
 *
 * The original pulled from the national portal, downloaded attachments and
 * screened whatever was new. Here the feed is the fixture backlog, so the shape
 * of the run is preserved — a batch at a time, with "more remaining" reported —
 * without any network access.
 */
export async function runIntake(
  tenantId: string,
  limit = 3,
): Promise<{
  fetched: number;
  attached: number;
  evaluated: number;
  failed: number;
  hasMore: boolean;
  titles: string[];
}> {
  const s = await ready();
  const take = s.backlog.splice(0, Math.max(1, limit));
  const titles: string[] = [];

  for (const index of take) {
    const id = await ingestFixture(s, index);
    titles.push(s.notices.get(id)!.title);
  }

  // Screen everything this workspace has not seen yet. A tender one workspace
  // has already screened is still new to another.
  const seen = s.evaluations.get(tenantId);
  let evaluated = 0;
  for (const id of s.notices.keys()) {
    if (seen?.has(id)) continue;
    evaluateInto(s, tenantId, id);
    evaluated++;
  }

  const attached = take.reduce((n, i) => n + NOTICE_FIXTURES[i].docs.length, 0);
  s.runs.push({
    id: s.nextRunId++,
    at: new Date().toISOString(),
    fetched: take.length,
    attached,
    evaluated,
    failed: 0,
    note: take.length === 0 ? "Nothing new in the feed" : titles.join("; "),
  });

  return {
    fetched: take.length,
    attached,
    evaluated,
    failed: 0,
    hasMore: s.backlog.length > 0,
    titles,
  };
}

/** Re-screen every tender for one workspace, without touching the feed. */
export async function rescreenAll(tenantId: string): Promise<number> {
  const s = await ready();
  let n = 0;
  for (const id of s.notices.keys()) {
    evaluateInto(s, tenantId, id);
    n++;
  }
  return n;
}

/** How many fixtures are still waiting in the simulated feed. */
export async function backlogSize(): Promise<number> {
  return (await ready()).backlog.length;
}
