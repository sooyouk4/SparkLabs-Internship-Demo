/**
 * Axes that can be computed exactly are computed in code, never inferred.
 * The rules mirror `criteria/criteria.md` — change both together.
 *
 * The thresholds come from the workspace's own bands. Those bands and the
 * rubric tables are produced from one place (`lib/tenant-scoring.ts`) so the
 * document can never say 14 days while the code measures 10.
 */

import { DEFAULT_SCORING, type TenantScoring } from "@/lib/tenant-scoring";

/** Days left. Null when there is no closing date, negative once it has passed. */
export function daysUntil(closesAt: string | null, now = new Date()): number | null {
  if (!closesAt) return null;
  const close = new Date(closesAt);
  if (Number.isNaN(close.getTime())) return null;
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const toDay = (d: Date) => Math.floor(d.getTime() / MS_PER_DAY);
  return toDay(close) - toDay(now);
}

/**
 * 1. Submission window (5 points)
 *
 * The bands are per workspace — a team that writes a proposal in three days
 * and one that needs a fortnight should not share a ruler.
 */
export function scoreDeadline(dday: number | null, s = DEFAULT_SCORING): number | null {
  if (dday === null) return null;
  if (dday < 0) return 0; // already closed
  const [b5, b4, b3, b2] = s.deadlineDays;
  if (dday >= b5) return 5;
  if (dday >= b4) return 4;
  if (dday >= b3) return 3;
  if (dday >= b2) return 2;
  return 1;
}

/**
 * 2. Contract value (5 points)
 * @param amount total contract value, tax included
 * @param laborRatioHigh whether staff cost dominates the budget. Null if unknown.
 */
export function scoreBudget(
  amount: number | null,
  laborRatioHigh: boolean | null,
  s: TenantScoring = DEFAULT_SCORING,
): number | null {
  if (amount === null) return null;

  // A budget that is mostly pass-through grant money scores 1 whatever its size.
  if (laborRatioHigh === false) return 1;

  // Too small to clear fixed costs — size is irrelevant at that point.
  if (s.budgetFloorUsd > 0 && amount < s.budgetFloorUsd) return 1;

  const [b5, b4, b3, b2] = s.budgetUsd;
  if (amount >= b5) return 5;
  if (amount >= b4) return 4;
  if (amount >= b3) return 3;
  if (amount >= b2) return 2;
  return 1;
}

/**
 * 3. Dedicated headcount — fewer is better, because staff cost eats the margin.
 *
 * **Unstated means the middle, 3.** That value was arrived at three times over:
 *  - It started at 5. Awarding full marks with no evidence pushed tenders whose
 *    attachments could not be read to the top of the list.
 *  - Then it became "unknown" and dropped out of the denominator. In practice
 *    headcount is rarely stated, so one of six axes was nearly always absent
 *    and the maximum sat at 25.
 *  - So: the middle. No unearned advantage either way, and the axis survives.
 */
const STAFF_UNKNOWN = 3;

export function scoreStaff(
  count: number | null,
  stated: boolean,
  s: TenantScoring = DEFAULT_SCORING,
): number {
  if (!stated || count === null || count <= 0) return STAFF_UNKNOWN;
  const [b5, b4, b3, b2] = s.staffCount;
  if (count <= b5) return 5;
  if (count <= b4) return 4;
  if (count <= b3) return 3;
  if (count <= b2) return 2;
  return 1;
}

/** 6. Overall (5 points) = mean of axes 1–5, rounded. */
export function scoreOverall(scores: (number | null)[]): number | null {
  const valid = scores.filter((s): s is number => s !== null);
  if (valid.length === 0) return null;
  return Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
}

export type { ScoreSet } from "@/lib/types";
import type { ScoreSet } from "@/lib/types";

/**
 * Total out of 30. Axes with no evidence are excluded rather than zeroed, and
 * the maximum shrinks with them — guessing to fill a gap quietly wrecks the
 * ranking.
 */
export function totalScore(s: ScoreSet): { total: number; maxPossible: number } {
  const axes = [s.deadline, s.budget, s.staff, s.onsite, s.trackRecord, s.overall];
  const valid = axes.filter((v): v is number => v !== null);
  return {
    total: valid.reduce((a, b) => a + b, 0),
    maxPossible: valid.length * 5,
  };
}

/** Internal review deadline defaults to seven days before the tender closes. */
export function defaultReviewDue(closesAt: string | null): string | null {
  if (!closesAt) return null;
  const d = new Date(closesAt);
  if (Number.isNaN(d.getTime())) return null;
  d.setDate(d.getDate() - 7);
  return d.toISOString();
}
