/**
 * Did the score actually predict anything?
 *
 * The tool gives every tender a mark out of 30 and calls it "strong recommend"
 * or "worth reviewing". Whether those labels mean anything had never been
 * checked. There is a screen for editing the rubric, but no way to tell whether
 * an edit made things better — so edits were made on instinct.
 *
 * The ingredients already exist: award results from the portal, and the
 * outcomes reviewers type in. This module puts them next to our score and asks
 * one question — **did the tenders we rated highly get won more often?**
 *
 * It does not move the bands. With a few dozen samples, adjusting automatically
 * means two unlucky losses rewrite the rubric. The judgement stays with a
 * person; this only supplies the evidence.
 */

/** One past tender with a known result. */
export type OutcomeRow = {
  noticeId: string;
  title: string;
  institution: string | null;
  closesAt: string | null;
  /** Our score. */
  total: number | null;
  maxPossible: number | null;
  /** Reviewer's decision — pending | go | skip */
  status: string | null;
  /** Reviewer's recorded outcome — Won, Lost at final stage, … */
  proposalResult: string | null;
  /** Value stated on the tender. */
  budget: number | null;
  winner: string | null;
  winnerAmount: number | null;
  openedAt: string | null;
};

export type Outcome = "won" | "lost" | "unknown";

const norm = (s: string) => s.toLowerCase().replace(/[\s()·.,\-_[\]]/g, "");

/** Do two company names refer to the same firm? Suffixes vary between records. */
export function sameCompany(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const strip = (s: string) => norm(s).replace(/(ltd|limited|llp|inc|plc|gmbh|co)$/g, "");
  const x = strip(a);
  const y = strip(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}

/**
 * Decide the result.
 *
 * **The reviewer's own entry beats the award record.** Award notices often list
 * only the consortium lead, so a contract won as a junior partner reads as lost.
 * Where a person has written it down, that is the fact.
 */
export function outcomeOf(row: OutcomeRow, ourNames: string[]): Outcome {
  const r = row.proposalResult?.trim();
  if (r === "Won" || r === "Contract stage") return "won";
  if (r === "Lost at final stage" || r === "Lost at presentation") return "lost";

  // A tender we never bid on has no result. Counting it as a loss would drag
  // the win rate down for no reason.
  if (row.status === "skip") return "unknown";
  if (!row.winner) return "unknown";
  if (ourNames.some((n) => sameCompany(row.winner, n))) return "won";

  // Only count a loss where we can see a bid was made.
  if (r === "Proposal submitted" || row.status === "go") return "lost";
  return "unknown";
}

/** Grade thresholds match the ones used on screen (0.85 / 0.7 / 0.5). */
export const GRADES = ["Strong recommend", "Recommend", "Worth reviewing", "Not recommended"] as const;
export type Grade = (typeof GRADES)[number];

export function gradeName(total: number | null, max: number | null): Grade | null {
  if (total === null || !max) return null;
  const pct = total / max;
  if (pct >= 0.85) return "Strong recommend";
  if (pct >= 0.7) return "Recommend";
  if (pct >= 0.5) return "Worth reviewing";
  return "Not recommended";
}

export type Bucket = {
  grade: Grade;
  /** Tenders with a settled result (won or lost). */
  decided: number;
  won: number;
  /** Null when the bucket is empty — showing 0% would read as "lost them all". */
  winRate: number | null;
};

export type Calibration = {
  rows: OutcomeRow[];
  decided: number;
  won: number;
  buckets: Bucket[];
  /**
   * Median of award value ÷ tender value. Our contract-value score uses the
   * published figure; if awards land well below it, the bands themselves are
   * measuring the wrong number.
   */
  priceRatio: number | null;
  /** One line in plain language, honest about thin evidence. */
  verdict: string;
};

export function calibrate(rows: OutcomeRow[], ourNames: string[]): Calibration {
  const tagged = rows.map((r) => ({ row: r, outcome: outcomeOf(r, ourNames) }));
  const settled = tagged.filter((t) => t.outcome !== "unknown");

  const buckets: Bucket[] = GRADES.map((grade) => {
    const inGrade = settled.filter((t) => gradeName(t.row.total, t.row.maxPossible) === grade);
    const won = inGrade.filter((t) => t.outcome === "won").length;
    return {
      grade,
      decided: inGrade.length,
      won,
      winRate: inGrade.length > 0 ? won / inGrade.length : null,
    };
  });

  const ratios = rows
    .filter((r) => r.winnerAmount && r.budget && r.budget > 0)
    .map((r) => r.winnerAmount! / r.budget!)
    // Drop outliers where the value field was blank and figures got mixed up.
    .filter((v) => v > 0.3 && v < 1.5)
    .sort((a, b) => a - b);

  const decided = settled.length;
  const won = settled.filter((t) => t.outcome === "won").length;

  return {
    rows,
    decided,
    won,
    buckets,
    priceRatio: ratios.length > 0 ? ratios[Math.floor(ratios.length / 2)] : null,
    verdict: verdictOf(decided, buckets),
  };
}

/**
 * Never claim the rubric is wrong on thin evidence. A win rate that flips on
 * ten samples is usually chance, and acting on it breaks bands that were fine.
 */
function verdictOf(decided: number, buckets: Bucket[]): string {
  if (decided === 0) {
    return "No settled results yet. Record the outcome on tenders you bid for and they will collect here once awards are published.";
  }
  if (decided < 10) {
    return `Only ${decided} settled result${decided === 1 ? "" : "s"} so far. Too few to change the rubric on — wait until there are more than ten.`;
  }

  const high = buckets.filter((b) => b.grade === "Strong recommend" || b.grade === "Recommend");
  const low = buckets.filter((b) => b.grade === "Worth reviewing" || b.grade === "Not recommended");
  const rate = (bs: Bucket[]) => {
    const d = bs.reduce((n, b) => n + b.decided, 0);
    return d > 0 ? bs.reduce((n, b) => n + b.won, 0) / d : null;
  };
  const hi = rate(high);
  const lo = rate(low);

  if (hi === null || lo === null) {
    return `All ${decided} settled results sit in one half of the scale, so there is nothing to compare. Bid on a few lower-rated tenders before drawing conclusions.`;
  }
  const gap = hi - lo;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  if (gap >= 0.15) {
    return `The score is doing its job — ${pct(hi)} above the recommend line against ${pct(lo)} below it. Leave the rubric alone.`;
  }
  if (gap <= -0.05) {
    return `The score is inverted — ${pct(hi)} above the recommend line against ${pct(lo)} below it. Look again at the weightings.`;
  }
  return `The score is not separating outcomes — ${pct(hi)} above the recommend line against ${pct(lo)} below it. Check which criterion is idling.`;
}
