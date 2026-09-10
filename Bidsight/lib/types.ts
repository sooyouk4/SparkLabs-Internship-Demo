/**
 * Shared row shapes.
 *
 * In the original build these lived next to the SQL queries that produced
 * them. The demo store keeps the same shapes so the UI is unchanged, but the
 * types no longer belong to any database, so they live on their own.
 */

/** A tender as it arrives from the source portal, before screening. */
export type NoticeRow = {
  id: string;
  kind: string;
  title: string;
  notice_institution: string | null;
  demand_institution: string | null;
  noticed_at: string | null;
  closes_at: string | null;
  opens_at: string | null;
  bid_method: string | null;
  contract_method: string | null;
  estimated_price: number | null;
  budget_amount: number | null;
  detail_url: string | null;
  collected_via: string | null;
  /** Raw feed fields, kept verbatim so the detail view can show provenance. */
  raw: Record<string, string | undefined>;
};

export type AttachmentRow = {
  notice_id: string;
  name: string;
  url: string;
  ext: string | null;
  bytes: number;
  text: string | null;
  parsed: boolean;
  note: string | null;
  /**
   * How the text in this row was produced. The demo must never blur these:
   *
   *  - `seeded`    the file was generated locally and parsed by the real
   *                extractor for its format
   *  - `simulated` the format cannot be authored here, so the extraction
   *                result is written by hand and labelled as such
   *  - `uploaded`  a file the viewer dropped in, parsed locally
   */
  origin: "seeded" | "simulated" | "uploaded";
};

export type ScoreSet = {
  deadline: number | null;
  budget: number | null;
  staff: number | null;
  onsite: number | null;
  trackRecord: number | null;
  overall: number | null;
};

export type EvaluationInput = {
  noticeId: string;
  relevant: boolean;
  orgType: string | null;
  projectPeriod: string | null;
  kpiIssue: string | null;
  notes: string | null;
  budgetEstimate: number | null;
  laborRatioHigh: boolean | null;
  staffCount: number | null;
  scores: ScoreSet;
  total: number;
  maxPossible: number;
  summary: string;
  recommendation: string;
  rationale: Record<string, string>;
  /** Which engine produced this — always `local-rules` in the demo. */
  model: string;
  /** True when the screener wants a human to look before anything is decided. */
  needsReview: boolean;
  /**
   * Why it was flagged. Stored, not just rendered, because acknowledging a flag
   * has to record *what* was acknowledged — otherwise a later re-screen cannot
   * tell a still-standing concern from a brand new one.
   */
  needsReviewReason: string;
  evaluatedAt: string;
};

/** One row of the dashboard: notice + evaluation + review + attachments. */
export type DashboardRow = {
  id: string;
  kind: string;
  title: string;
  notice_institution: string | null;
  demand_institution: string | null;
  closes_at: string | null;
  noticed_at: string | null;
  opens_at: string | null;
  bid_method: string | null;
  contract_method: string | null;
  detail_url: string | null;
  estimated_price: number | null;
  budget_amount: number | null;
  /**
   * How this tender was picked up — the whole-range sweep, or which keyword
   * search matched. Recorded at intake, so later keyword edits do not rewrite
   * it.
   */
  collected_via: string | null;
  /** Recomputed from the *current* keyword list on every read. */
  matched_keywords: string[];
  // evaluation
  relevant: boolean | null;
  org_type: string | null;
  project_period: string | null;
  kpi_issue: string | null;
  notes: string | null;
  budget_estimate: number | null;
  staff_count: number | null;
  score_deadline: number | null;
  score_budget: number | null;
  score_staff: number | null;
  score_onsite: number | null;
  score_track: number | null;
  score_overall: number | null;
  total: number | null;
  max_possible: number | null;
  summary: string | null;
  recommendation: string | null;
  rationale: Record<string, string> | null;
  /** Flagged by the screener and not yet acknowledged by a person. */
  needs_review: boolean | null;
  needs_review_reason: string | null;
  evaluated_at: string | null;
  // review
  review_due: string | null;
  review_org_type: string | null;
  status: string | null;
  proposal_result: string | null;
  memo: string | null;
  /** Who last changed the review state, and when. */
  reviewed_by: string | null;
  reviewed_at: string | null;
  /** Reviewer disagreed with the screener and said so. */
  override_reason: string | null;
  // attachments
  attachment_count: number | null;
  attachment_parsed: number | null;
  attachment_names: string | null;
  attachment_docs:
    | { name: string; url: string; parsed: boolean; origin: string; ext: string }[]
    | null;
};

export type ListOptions = {
  onlyRelevant?: boolean;
  includeExpired?: boolean;
  minTotal?: number;
  search?: string;
  status?: string;
  needsReview?: boolean;
};

export type CommentRow = {
  id: number;
  notice_id: string;
  author: string;
  author_name: string | null;
  stance: string;
  body: string;
  created_at: string;
  updated_at: string | null;
};

/** One entry in the per-tender audit trail. */
export type AuditRow = {
  id: number;
  notice_id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
};

/** A past award, used to sanity-check the rubric against real outcomes. */
export type AwardRow = {
  notice_id: string;
  company: string;
  amount: number | null;
  opened_at: string | null;
  title: string;
};

export type RunLog = {
  id: number;
  at: string;
  fetched: number;
  attached: number;
  evaluated: number;
  failed: number;
  note: string;
};
