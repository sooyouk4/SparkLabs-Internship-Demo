/**
 * Read the scoring bands back out of a rubric document.
 *
 * **The document is the rubric.** Edit the tables on screen and the scores must
 * follow — keeping a separate copy means someone edits the document, sees no
 * change in the scores, and only works out why days later.
 *
 * Submission window, contract value and headcount are computed in code, so
 * those three tables are the ones parsed here. On-site, track record and
 * overall are judged against the prose, and there is nothing to extract.
 *
 * Table layout varies. Generated documents write `| condition | score |`, and a
 * hand-written one may put the score first. The header row decides. A table
 * that cannot be read is **left alone rather than zeroed** — overwriting it
 * would silently break that criterion — and the caller is told.
 */

import { DEFAULT_SCORING, type Bands, type TenantScoring } from "@/lib/tenant-scoring";

export type ParsedCriteria = {
  scoring: TenantScoring;
  /** Tables that could not be read, shown to the person who just saved. */
  warnings: string[];
};

type Axis = { key: string; label: string; match: RegExp };

const AXES: Axis[] = [
  { key: "deadline", label: "Submission window", match: /submission\s*window|deadline/i },
  { key: "budget", label: "Contract value", match: /contract\s*value|budget/i },
  { key: "staff", label: "Dedicated headcount", match: /dedicated\s*headcount|headcount|staff/i },
];

export function parseCriteriaTables(md: string, base = DEFAULT_SCORING): ParsedCriteria {
  const found = collectTables(md);
  const warnings: string[] = [];
  const scoring: TenantScoring = { ...base };

  const dl = found.get("deadline");
  if (dl) {
    const b = dl.slice(0, 4).map(firstNumber);
    if (b.every((n) => n !== null)) scoring.deadlineDays = b as Bands;
    else warnings.push("could not read day counts from the submission-window table");
  }

  const bg = found.get("budget");
  if (bg) {
    const b = bg.slice(0, 4).map(parseUsd);
    if (b.every((n) => n !== null)) scoring.budgetUsd = b as Bands;
    else warnings.push("could not read amounts from the contract-value table");
  }

  const st = found.get("staff");
  if (st) {
    const b = st.slice(0, 4).map(firstNumber);
    if (b.every((n) => n !== null)) scoring.staffCount = b as Bands;
    else warnings.push("could not read people counts from the headcount table");
  }

  return { scoring, warnings };
}

/**
 * Find the first table under each heading and pull the conditions out in
 * 5→1 order. The score column is read explicitly, so a document written from
 * 1 upwards still parses.
 */
function collectTables(md: string): Map<string, string[]> {
  const lines = md.split("\n");
  const out = new Map<string, string[]>();
  let axis: Axis | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("#")) {
      axis = AXES.find((a) => a.match.test(line)) ?? null;
      continue;
    }
    if (!axis || out.has(axis.key)) continue;
    if (!isTableHeader(lines, i)) continue;

    const header = cells(lines[i]);
    const scoreCol = header.findIndex((c) => /score/i.test(c));
    const condCol = scoreCol === 0 ? 1 : 0;

    const byScore = new Map<number, string>();
    for (let k = i + 2; k < lines.length && lines[k].trim().startsWith("|"); k++) {
      const c = cells(lines[k]);
      const score = firstNumber(c[scoreCol === -1 ? 1 : scoreCol] ?? "");
      const cond = (c[condCol] ?? "").trim();
      // First row wins. A hand-written rubric may list the same score twice,
      // the second time as an aside rather than a threshold.
      if (score !== null && score >= 1 && score <= 5 && cond && !byScore.has(score)) {
        byScore.set(score, cond);
      }
    }
    if (byScore.size >= 4) {
      out.set(
        axis.key,
        [5, 4, 3, 2, 1].map((n) => byScore.get(n) ?? ""),
      );
    }
  }
  return out;
}

/** "14 days or more" → 14, "10–13 days" → 10, "1 or fewer" → 1 */
function firstNumber(s: string): number | null {
  const m = s.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/**
 * "$600K or more" → 600000, "$1.2M" → 1200000, "600,000" → 600000
 *
 * **Only the first amount on the line is read.** Rows are often written as a
 * range ("$60K up to $200K"); adding the numbers up would produce a threshold
 * that exists nowhere. Each row means "at or above this", so the lower bound is
 * the whole answer.
 */
function parseUsd(s: string): number | null {
  const t = s.replace(/[,\s]/g, "");
  const m = /\$?(\d+(?:\.\d+)?)([KM])?/i.exec(t);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  const unit = m[2]?.toUpperCase();
  if (unit === "M") return Math.round(n * 1_000_000);
  if (unit === "K") return Math.round(n * 1_000);
  // A bare number is dollars. Single digits are almost certainly a dropped
  // unit, so treat those as unreadable rather than as $6.
  return n >= 1000 ? Math.round(n) : null;
}

function isTableHeader(lines: string[], i: number): boolean {
  if (!lines[i]?.trim().startsWith("|")) return false;
  const sep = lines[i + 1]?.trim() ?? "";
  return /^\|[\s:|-]+\|$/.test(sep) && sep.includes("-");
}

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());
}
