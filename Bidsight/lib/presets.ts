/**
 * Sector presets — the starting point for a new workspace.
 *
 * The operator's own rubric was tuned for an accelerator. Handing it unchanged
 * to a software integrator makes no sense: for them "dedicated staff on site"
 * is normal rather than a penalty, and "obligation to co-invest" is a concept
 * that never appears.
 *
 * So a preset **keeps the 6 × 5 structure fixed and swaps out what the axes
 * mean plus the exclusion list.** Varying the structure per workspace would
 * push the split all the way down into the scoring code and the row shapes.
 *
 * Once onboarding finishes, the generated rubric is stored as a document on
 * the workspace and edited there. The preset is only a seed.
 */

import type { Keyword } from "@/lib/keywords";
import {
  DEFAULT_SCORING,
  SCORE_ROWS,
  budgetRowLabel,
  deadlineRowLabel,
  staffRowLabel,
  usd,
  type TenantScoring,
} from "@/lib/tenant-scoring";

export type PresetId = "accelerator" | "systems" | "marketing" | "research" | "training";

export type Preset = {
  id: PresetId;
  label: string;
  /** One line that answers "is this us?" during onboarding. */
  hint: string;
  /** What this sector is actually chasing — becomes the rubric's scope section. */
  scope: string;
  /** Tender shapes to drop, with the reason. */
  avoidTypes: { type: string; why: string }[];
  /** The three axes whose meaning changes by sector. */
  staffRule: string;
  onsiteRule: string;
  trackRecordRule: string;
  /** Seed intake keywords. */
  keywords: Keyword[];
};

const kw = (term: string, tier: "strong" | "broad", aliases: string[] = []): Keyword => ({
  term,
  tier,
  aliases,
  enabled: true,
});

export const PRESETS: Preset[] = [
  {
    id: "accelerator",
    label: "Startup support & accelerator operator",
    hint: "You design and run incubation, investor-readiness and open-innovation programmes",
    scope:
      "Contracts to design, run and report on startup support programmes: acceleration, " +
      "incubation, investor readiness (demo days, pitch events, investor introductions) and " +
      "corporate open-innovation matching.",
    avoidTypes: [
      {
        type: "research-report",
        why: "The deliverable is a document, so programme delivery capability is never assessed",
      },
      {
        type: "policy-consulting",
        why: "Redesigning governance or assessment frameworks is a different discipline",
      },
      {
        type: "export-promotion",
        why: "Buyer matching and trade fairs are trade support, not company building",
      },
      {
        type: "study-tour",
        why: "Travel, flights and accommodation dominate the cost base",
      },
      {
        type: "event-management",
        why: "A one-off event leaves no cohort behind. Demo days and pitch events are the exception",
      },
      {
        type: "marketing-comms",
        why: "Promoting a programme is not running one",
      },
      {
        type: "facilities-other",
        why: "Facilities, maintenance, goods and administration are outside our scope entirely",
      },
    ],
    staffRule:
      "Number of dedicated people the tender demands. Fewer is better — salaried headcount is what eats the margin.",
    onsiteRule:
      "Whether staff must sit in the buying authority's offices. No obligation, or one or two " +
      "visits a week, scores high; permanent presence scores low.",
    trackRecordRule:
      "How close this is to acceleration, investor-readiness or incubation work we have delivered. " +
      "A repeat engagement with the same buying authority is the condition for full marks.",
    keywords: [
      kw("startup", "strong", ["start-up", "start up", "startups"]),
      kw("accelerator", "strong", ["acceleration", "accelerating", "accelerate"]),
      kw("incubation", "strong", ["incubator", "incubating"]),
      kw("venture", "strong", ["ventures"]),
      kw("investor readiness", "strong", ["demo day", "demoday", "pitch day", "investment readiness"]),
      kw("scale-up", "broad", ["scaleup", "scale up"]),
      kw("cohort", "broad", ["batch"]),
      kw("global", "broad", ["international", "overseas"]),
    ],
  },
  {
    id: "systems",
    label: "Systems integration & software delivery",
    hint: "You build, extend and maintain information systems",
    scope:
      "Building, modernising and maintaining information systems; web and mobile delivery; " +
      "data platform work. Contracts dominated by hardware supply are out of scope.",
    avoidTypes: [
      { type: "hardware-supply", why: "Equipment purchase leaves no development margin" },
      { type: "body-shopping", why: "Contracts that only want bodies on site pay poorly" },
      { type: "assurance", why: "Assurance conflicts with delivery, so we cannot bid for both" },
      { type: "strategy-planning", why: "Information strategy planning is separate from building" },
    ],
    staffRule:
      "Required team size and seniority mix. Heavy demand for senior grades raises cost, so it scores lower.",
    onsiteRule:
      "Whether development must happen on the buyer's premises. Remote or hybrid scores high; " +
      "full-time presence for the whole contract scores low.",
    trackRecordRule:
      "Delivery in the same domain and on a comparable stack, plus whether we clear the tender's " +
      "own experience requirement.",
    keywords: [
      kw("information system", "strong", ["information systems"]),
      kw("platform", "strong"),
      kw("modernisation", "strong", ["modernization", "system upgrade"]),
      kw("software", "strong", ["sw"]),
      kw("integration", "strong"),
      kw("maintenance", "broad", ["support services"]),
      kw("data", "broad"),
      kw("cloud", "broad"),
    ],
  },
  {
    id: "marketing",
    label: "Marketing & communications agency",
    hint: "You run brand campaigns, content and channels",
    scope:
      "Communications and marketing services: brand campaigns, video and content production, " +
      "channel management.",
    avoidTypes: [
      { type: "print-production", why: "Print is priced per unit, so planning skill is not assessed" },
      { type: "event-management", why: "Staging and equipment hire dominate the cost base" },
      { type: "media-buying", why: "When media spend is most of the budget, the fee is small" },
      { type: "survey-research", why: "Polling and field research is a separate discipline" },
    ],
    staffRule: "Dedicated staff the tender demands. Agencies lose on high fixed headcount.",
    onsiteRule: "Required presence at the buyer's offices. Less is better.",
    trackRecordRule:
      "Comparable public-sector campaign, video or channel work, with repeat engagements weighted highest.",
    keywords: [
      kw("communications", "strong", ["comms"]),
      kw("marketing", "strong"),
      kw("campaign", "strong"),
      kw("content", "strong"),
      kw("brand", "broad", ["branding"]),
      kw("video", "broad", ["film production"]),
      kw("channel management", "broad", ["social media"]),
    ],
  },
  {
    id: "research",
    label: "Research, analysis & consulting",
    hint: "You deliver policy studies, surveys and feasibility work",
    scope:
      "Policy research, statistical and field surveys, feasibility studies, and framework design " +
      "consulting.",
    avoidTypes: [
      { type: "fieldwork-only", why: "Subcontracted fieldwork alone carries no margin" },
      { type: "event-management", why: "Running forums and seminars does not assess research capability" },
      { type: "system-build", why: "Anything with development in it needs a consortium" },
    ],
    staffRule:
      "Required researcher grades and numbers. Demanding several doctoral-level staff raises cost, so it scores lower.",
    onsiteRule: "Presence and reporting frequency at the buyer's offices. Less is better.",
    trackRecordRule:
      "Prior studies in the same subject area, and whether we clear the tender's research-experience requirement.",
    keywords: [
      kw("research", "strong", ["study"]),
      kw("survey", "strong"),
      kw("feasibility", "strong"),
      kw("policy", "strong"),
      kw("consulting", "broad", ["advisory"]),
      kw("master plan", "broad", ["strategic plan"]),
      kw("evaluation", "broad"),
    ],
  },
  {
    id: "training",
    label: "Training & workforce development",
    hint: "You run vocational training, bootcamps and upskilling programmes",
    scope:
      "Design, delivery and reporting of vocational training, workforce upskilling and bootcamp " +
      "programmes.",
    avoidTypes: [
      { type: "venue-hire", why: "When the contract is mostly room hire, delivery skill is not assessed" },
      { type: "courseware-only", why: "Producing materials in isolation pays poorly" },
      { type: "study-tour", why: "Overseas study trips have a different cost structure" },
      { type: "accredited-degree", why: "Degree awarding requires accreditation we do not hold" },
    ],
    staffRule: "Dedicated delivery staff required. Fewer is better.",
    onsiteRule: "Required presence at the training venue or the buyer's offices. Less is better.",
    trackRecordRule:
      "Comparable programmes delivered, with completion and placement outcomes. Repeat engagements score highest.",
    keywords: [
      kw("training", "strong", ["training programme", "training program"]),
      kw("vocational", "strong"),
      kw("bootcamp", "strong", ["boot camp"]),
      kw("upskilling", "strong", ["reskilling"]),
      kw("workforce development", "strong", ["talent development"]),
      kw("academy", "broad"),
      kw("curriculum", "broad"),
    ],
  },
];

export function getPreset(id: string | null | undefined): Preset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}

/**
 * Build a rubric document from a preset plus the workspace's own bands.
 *
 * The structure is fixed because the screening engine and the scoring code
 * both assume these six axes — adding or removing one would ripple into the
 * stored row shape.
 *
 * The result is saved on the workspace and edited from the settings screen, so
 * this function only ever produces the first draft.
 */
export function buildCriteria(opts: {
  companyName: string;
  preset: Preset;
  /** Extra exclusions the workspace wrote during onboarding. */
  extraAvoid?: string;
  /** The bands chosen during onboarding — every number in the tables. */
  scoring?: TenantScoring;
}): string {
  const { companyName, preset } = opts;
  const sc = opts.scoring ?? DEFAULT_SCORING;
  const rows = (label: (score: number) => string) =>
    SCORE_ROWS.map((n) => `| ${label(n)} | ${n} |`).join("\n");
  const avoid =
    sc.avoidTypes.length > 0
      ? preset.avoidTypes.filter((a) => sc.avoidTypes.includes(a.type))
      : preset.avoidTypes;
  const extraAvoid = sc.extraAvoid?.trim() || opts.extraAvoid?.trim() || "";

  return `# ${companyName} — tender screening rubric (30 points)

> **Order of evidence**
> 1. The attached statement of work and specification (extracted automatically)
> 2. Tender metadata (title, value, buying authority)
>
> On-site obligations, KPIs and the staff-cost ratio only ever appear in the
> attachments. When nothing could be read, use the default and record
> "attachment unavailable" rather than guessing.

> This document is the rubric. To change how tenders are scored, change this
> file — the screening engine reads it on every run.
> (Submission window, contract value and headcount are computed in code from
> the tables below, so those tables must stay machine-readable.)

Scoring is **6 criteria × 5 points = 30**.
A criterion with no supporting evidence is left unscored and **removed from the
denominator** — filling a gap with a guess quietly wrecks the ranking.

---

## 1. In scope

${preset.scope}

**Words in the title are not evidence.** Judge the actual scope of work. A
tender called "Startup Hub Support Services" whose scope is building
maintenance is out of scope.

### Exclusions

If one of these applies, record the type and quote the wording that proves it.
With no quotable evidence the answer is \`none\` — an impression from the title
is not grounds for exclusion.

| Type | Why we avoid it |
| --- | --- |
${avoid.map((a) => `| ${a.type} | ${a.why} |`).join("\n")}
${extraAvoid ? `\n**${companyName} — additional exclusions**\n\n${extraAvoid}\n` : ""}
---

## 2. Submission window (5 points) — computed

Days between now and the closing date. Is there time to write a proposal?

| Days remaining | Score |
| --- | --- |
${rows((n) => deadlineRowLabel(sc.deadlineDays, n))}

---

## 3. Contract value (5 points) — computed

Is this a size we can carry? Too small and it does not clear fixed costs; too
large and we lose on capacity and experience requirements.

| Contract value | Score |
| --- | --- |
${rows((n) => budgetRowLabel(sc.budgetUsd, n))}
${sc.budgetFloorUsd > 0 ? `\nAnything below ${usd(sc.budgetFloorUsd)} scores 1 regardless of size, because it cannot clear fixed costs.\n` : ""}
Value is taken in this order: the cost breakdown in the attachments, then the
tender's allocated budget, then its estimated price. If none of those exist the
criterion is removed from the denominator.

---

## 4. Dedicated headcount (5 points)

${preset.staffRule}

Only score this when the attachments **state a number**. "An appropriate team
will be assigned" is not a number — in that case use the middle value and say so.

| People required | Score |
| --- | --- |
${rows((n) => staffRowLabel(sc.staffCount, n))}

---

## 5. On-site requirement (5 points)

${preset.onsiteRule}

Three steps only, decided by how many people must be placed.

| Score | Condition |
| --- | --- |
| 5 | **No on-site presence required.** |
| 2 | **One person on site**, and that seat can be filled by hiring. |
| 0 | **On-site presence required** — two or more people, or one that hiring cannot cover. |

- On-site required but the number unstated → **0** (read conservatively)
- No on-site clause anywhere → **5**, recording "not stated"

---

## 6. Relevant track record (5 points)

${preset.trackRecordRule}

The evidence is the company profile document plus comparable past awards. If
the profile is empty this criterion is removed from the denominator — scoring
experience we cannot see makes the ranking move for no reason.

| Score | Condition |
| --- | --- |
| 5 | Same work, same buying authority, delivered before |
| 4 | Several comparable engagements |
| 3 | One comparable engagement |
| 2 | Adjacent experience only |
| 1 | No relevant experience |

---

## 7. Overall (5 points)

Everything the other criteria miss: how hard the scope is, how the award is
decided, whether the KPIs are achievable, and workload against budget.

Unrealistic KPIs or a scope that clearly exceeds the budget pull this down.
`;
}
