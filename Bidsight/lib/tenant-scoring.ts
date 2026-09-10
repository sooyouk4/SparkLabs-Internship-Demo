/**
 * Per-workspace scoring bands — the rubric tables, as data.
 *
 * The 6-axis × 5-point structure is fixed for every workspace. What changes is
 * the condition on each row.
 *
 * ── Why every row is stored, not derived ───────────────────────────────
 *
 * The first version took a single ceiling ("$600K") and split the bands
 * automatically. Simple to render, impossible to correct: there was no way to
 * move only the 4-point row. The rubric document showed a table nobody could
 * edit, so people went back to editing markdown by hand.
 *
 * So each row is kept as a value. The screen shows the table and edits it in
 * place, the scoring code reads the same values, and the generated rubric
 * document is built from them too. All three read one source. The worst state
 * is a table that says 14 days while the code measures 10 — nobody notices.
 *
 * ── Numbers vs. sentences ─────────────────────────────────────────────
 *
 * Submission window, contract value and headcount are computed in code, so
 * those rows need numbers, and only those numbers live here.
 *
 * On-site, track record and overall are judged against the rubric text, so
 * their rows are *not* stored here. Copying values the code never reads only
 * lets them drift out of sync with the document.
 */

const MILLION = 1_000_000;

/** Thresholds for the 5/4/3/2 rows. The 1-point row is "everything below". */
export type Bands = [number, number, number, number];

export type TenantScoring = {
  /** Submission window: days remaining for each score, descending. */
  deadlineDays: Bands;
  /** Contract value: amount at or above which each score applies, descending. */
  budgetUsd: Bands;
  /** Below this, score 1 regardless of size. 0 disables the floor. */
  budgetFloorUsd: number;
  /** Dedicated headcount: at or below this many people, ascending. */
  staffCount: Bands;
  /** Which of the preset's exclusion types this workspace actually uses. */
  avoidTypes: string[];
  /** Free-text extra exclusions. */
  extraAvoid: string;
};

/**
 * Defaults mirror the rubric shipped in `criteria/criteria.md`.
 * Changing these moves the score of every workspace that never set its own.
 */
export const DEFAULT_SCORING: TenantScoring = {
  deadlineDays: [14, 10, 7, 4],
  budgetUsd: [600_000, 400_000, 200_000, 60_000],
  budgetFloorUsd: 0,
  staffCount: [1, 2, 3, 4],
  avoidTypes: [],
  extraAvoid: "",
};

export const SCORE_ROWS = [5, 4, 3, 2, 1] as const;

/**
 * Spread rows apart so none of them collapses.
 *
 * If two adjacent rows share a value, the score between them can never occur —
 * visible in the table, unreachable in practice. Only values we derived get
 * adjusted; hand-entered ones are left alone.
 */
export function descending(v: number[], step = 1): Bands {
  const out = [...v];
  for (let i = 1; i < out.length; i++) {
    if (out[i] >= out[i - 1]) out[i] = Math.max(0, out[i - 1] - step);
  }
  return out as Bands;
}

export function ascending(v: number[], step = 1): Bands {
  const out = [...v];
  for (let i = 1; i < out.length; i++) {
    if (out[i] <= out[i - 1]) out[i] = out[i - 1] + step;
  }
  return out as Bands;
}

/* ── Readable labels ──────────────────────────────────────────────────── */

/** 600000 → "$600K", 1200000 → "$1.2M" */
export function usd(amount: number): string {
  if (amount >= MILLION) return `$${trim(amount / MILLION)}M`;
  if (amount >= 1_000) return `$${Math.round(amount / 1_000)}K`;
  return `$${amount.toLocaleString("en-US")}`;
}

function trim(v: number): string {
  return v.toFixed(1).replace(/\.0$/, "");
}

/** One table row as a sentence — the screen and the rubric use the same text. */
export function deadlineRowLabel(b: Bands, score: number): string {
  const [b5, b4, b3, b2] = b;
  if (score === 5) return `${b5} days or more`;
  if (score === 4) return range(b4, b5 - 1, "days");
  if (score === 3) return range(b3, b4 - 1, "days");
  if (score === 2) return range(b2, b3 - 1, "days");
  return `${b2 - 1} days or fewer`;
}

export function budgetRowLabel(b: Bands, score: number): string {
  const [b5, b4, b3, b2] = b;
  if (score === 5) return `${usd(b5)} or more`;
  if (score === 4) return `${usd(b4)} or more`;
  if (score === 3) return `${usd(b3)} or more`;
  if (score === 2) return `${usd(b2)} or more`;
  return "below that";
}

export function staffRowLabel(b: Bands, score: number): string {
  const [b5, b4, b3, b2] = b;
  if (score === 5) return `${b5} or fewer`;
  if (score === 4) return range(b4, b4, "people");
  if (score === 3) return range(b3, b3, "people");
  if (score === 2) return range(b2, b2, "people");
  return `${b2 + 1} or more`;
}

function range(lo: number, hi: number, unit: string): string {
  return lo >= hi ? `${lo} ${unit}` : `${lo}–${hi} ${unit}`;
}
