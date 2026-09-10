/**
 * Pick the portfolio companies a tender might suit.
 *
 * ── Why this is computed, not screened ────────────────────────────────
 *
 * Full screening runs per workspace. Running it for every company against every
 * open tender is quadratic work, and most of those pairs were never plausible
 * in the first place. What is needed here is not a ranking but a shortlist —
 * cutting a dozen candidates down to three. Once it is narrowed, the proper
 * screening runs for whichever company is chosen.
 *
 * ── What counts as a signal ───────────────────────────────────────────
 *
 * The things a person actually looks at:
 *
 *   1. do that company's keywords appear in the title    — the strongest signal
 *   2. have they worked for this buying authority before — repeat work is the
 *                                                          condition for full
 *                                                          track-record marks
 *   3. is the contract a size they handle                — read off their bands
 *   4. is there time left to write a proposal            — same
 *
 * Signal 2 is decided by looking for the authority's name in their profile.
 * Crude, but it works, because the profile is structured around buying
 * authorities.
 */

import type { Keyword } from "@/lib/keywords";
import { scoreBudget, scoreDeadline, daysUntil } from "@/lib/scoring";
import { DEFAULT_SCORING, type TenantScoring } from "@/lib/tenant-scoring";

export type MatchCompany = {
  id: string;
  name: string;
  keywords: Keyword[];
  scoring: TenantScoring;
  profileMd: string | null;
  /**
   * Vocabulary lifted from the business plan — **what makes companies
   * distinguishable.**
   *
   * Intake keywords mostly come from the sector preset, so companies in the
   * same sector carry identical lists and the ranking has nothing to work with.
   * Business-plan terms differ per company, and only then does the order mean
   * something.
   */
  planTerms?: string[];
};

export type MatchNotice = {
  title: string;
  institution: string | null;
  budget: number | null;
  closesAt: string | null;
  /**
   * Extracted statement-of-work text.
   *
   * Titles like "Regional Support Programme 2026" reveal nothing. The body says
   * what the work actually is. The text is already extracted, so reading it
   * costs nothing — but it is weighted **lower** than the title, because a long
   * document mentions every field at least once.
   */
  body?: string | null;
};

export type Match = {
  id: string;
  name: string;
  /** 0–100. A shortlisting number, not a score — screening produces the score. */
  fit: number;
  /** Why this company surfaced. A bare name convinces nobody. */
  reasons: string[];
  /** That company's keywords found in the title. */
  hits: string[];
  /** Business-plan terms found in the title. */
  planHits: string[];
};

const norm = (s: string) => s.toLowerCase().replace(/[\s-]+/g, "");

/**
 * Which of this company's keywords appear in the text.
 *
 * @param min how many occurrences count. A title needs one — it is short enough
 *            that a word cannot be incidental. A long body needs two, because
 *            background sections touch every field once.
 */
function hitKeywords(text: string, keywords: Keyword[], min = 1): { strong: string[]; broad: string[] } {
  const hay = norm(text);
  const strong: string[] = [];
  const broad: string[] = [];
  for (const k of keywords) {
    if (!k.enabled) continue;
    const forms = [k.term, ...(k.aliases ?? [])].filter(Boolean);
    // Aliases count towards the same term — "startup" and "start-up" are one word.
    const total = forms.reduce((n, f) => n + countOf(hay, norm(f)), 0);
    if (total >= min) (k.tier === "strong" ? strong : broad).push(k.term);
  }
  return { strong, broad };
}

/** Non-overlapping count, capped — there is no need to count past the threshold. */
function countOf(hay: string, needle: string, cap = 3): number {
  if (!needle) return 0;
  let n = 0;
  let i = hay.indexOf(needle);
  while (i >= 0 && n < cap) {
    n++;
    i = hay.indexOf(needle, i + needle.length);
  }
  return n;
}

function hitTerms(text: string, terms: string[], min = 1): string[] {
  if (terms.length === 0) return [];
  const hay = norm(text);
  return terms.filter((t) => {
    if (!t) return false;
    const n = norm(t);
    if (min <= 1) return hay.includes(n);
    return countOf(hay, n, min) >= min;
  });
}

/**
 * Does the profile mention this buying authority?
 * Short names are skipped — a three-letter string turns up in any document by
 * accident.
 */
function knowsInstitution(profileMd: string | null, institution: string | null): boolean {
  if (!profileMd || !institution) return false;
  const inst = institution.trim();
  if (inst.length < 5) return false;
  return norm(profileMd).includes(norm(inst));
}

export function matchNotice(notice: MatchNotice, companies: MatchCompany[]): Match[] {
  const dday = daysUntil(notice.closesAt);
  const out: Match[] = [];
  const body = notice.body ?? "";

  for (const c of companies) {
    const { strong, broad } = hitKeywords(notice.title, c.keywords);
    const planHits = hitTerms(notice.title, c.planTerms ?? []);
    // Fall back to the body only for terms the title did not already supply.
    const bodyStrong = body
      ? hitKeywords(body, c.keywords, 2).strong.filter((t) => !strong.includes(t))
      : [];
    const bodyPlan = body
      ? hitTerms(body, c.planTerms ?? [], 2).filter((t) => !planHits.includes(t))
      : [];

    // No signal at all means not a candidate. Without this cut every company
    // lines up on a low score and the screen becomes noise rather than a list.
    if (
      strong.length === 0 &&
      broad.length === 0 &&
      planHits.length === 0 &&
      bodyStrong.length === 0 &&
      bodyPlan.length === 0
    ) {
      continue;
    }

    const sc = c.scoring ?? DEFAULT_SCORING;
    const reasons: string[] = [];
    let fit = 0;

    if (strong.length > 0) {
      fit += 45;
      reasons.push(`core keyword ${strong.slice(0, 3).join(" · ")}`);
    } else if (broad.length > 0) {
      fit += 15;
      reasons.push(`related keyword ${broad.slice(0, 3).join(" · ")}`);
    }

    /*
      A business-plan term in the title means the company genuinely does this.
      It could outrank keywords, but it is counted from a document and can be
      wrong, so it sits below a core keyword. Several hits count for more.
    */
    if (planHits.length > 0) {
      fit += Math.min(30, 12 + (planHits.length - 1) * 9);
      reasons.push(`business focus ${planHits.slice(0, 3).join(" · ")}`);
    }

    /*
      Body-only hits count for much less — background sections mention every
      field once, so only terms appearing twice are counted at all.
    */
    if (bodyStrong.length > 0 || bodyPlan.length > 0) {
      fit += Math.min(18, (bodyStrong.length + bodyPlan.length) * 7);
      reasons.push(`in the scope of work: ${[...bodyStrong, ...bodyPlan].slice(0, 3).join(" · ")}`);
    }

    if (knowsInstitution(c.profileMd, notice.institution)) {
      fit += 25;
      reasons.push(`prior work with ${notice.institution}`);
    }

    const b = scoreBudget(notice.budget, null, sc);
    if (b !== null) {
      fit += ((b - 1) / 4) * 20;
      if (b >= 4) reasons.push("size they handle");
      else if (b <= 2) reasons.push("size is off");
    }

    const d = scoreDeadline(dday, sc);
    if (d !== null) {
      fit += ((Math.max(d, 0) - 1) / 4) * 10;
      if (d <= 2) reasons.push("very little time left");
    }

    out.push({
      id: c.id,
      name: c.name,
      fit: Math.round(Math.max(0, Math.min(100, fit))),
      reasons,
      hits: [...strong, ...broad],
      planHits,
    });
  }

  return out.sort((a, b) => b.fit - a.fit || a.name.localeCompare(b.name));
}
