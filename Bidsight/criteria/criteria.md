# Tender screening rubric (30 points)

> **Fictional document.** Northwind Ventures, the buying authorities and the
> engagements named here do not exist. This file exists so the public demo has
> a realistic rubric to screen against.

> **Order of evidence**
> 1. The attached statement of work and specification (extracted automatically)
> 2. Tender metadata (title, value, buying authority)
>
> On-site obligations, KPIs and the staff-cost ratio only ever appear in the
> attachments. When nothing could be read, use the default and record
> "attachment unavailable" rather than guessing.

> This file is the single rubric. If the standard changes, change this file.
> The screening engine reads it on every run — no code change is needed.
> (Submission window, contract value and headcount are computed in
> `lib/scoring.ts`, so the tables below must stay machine-readable. Change the
> tables and the code follows.)

Scoring is **6 criteria × 5 points = 30**.

---

## 0. Intake keywords (before scoring)

> ⚠️ **This section is about what we collect, not about what counts as our
> work.** Whether a tender is in scope is decided from the scope of work alone —
> a word in the title is not evidence.

If any of these appears in a title we pull the tender in. Whether it is then
*forced* onto the review list depends on the tier.

| Tier | Keywords | Intake | Screening |
| --- | --- | --- | --- |
| **Strong** | startup · accelerator · incubation · venture · investor readiness | always | **forces the in-scope decision back to yes** |
| **Broad** | scale-up · cohort · global | always | left to the screener |

**Why the split:** across a full quarter of postings, `global` on its own
accounted for the majority of keyword matches, and almost all of those were
unrelated — school exchange trips, international tax filings. Forcing those onto
the review list buries everything worth reading. **Intake still happens**, so a
genuine opportunity is recovered by the screener.

Intake runs in two passes — a sweep of the whole date range **plus** a title
search per keyword. The second pass exists because the sweep can be truncated
by the portal's response limit.

Spelling drift is absorbed: "start-up", "Start Up", "demo day" (→ investor
readiness), "batch" (→ cohort).

### Intake scope

- **Services only.** Goods, works and concessions are dropped at intake.

---

## 0-1. Exclusions — these override everything

If one of these applies the tender is excluded **regardless of score**, even
when a strong keyword matched. Rules that discard must outrank rules that
rescue.

### Obligation to co-invest

**We do not invest our own capital.** If the delivery partner has to commit
funds, no other condition can make the tender workable.

| Excluded (capital required) | Not excluded (capital not required) |
| --- | --- |
| Seed cheques into cohort companies | Investor-readiness **support** and coaching |
| Matching-fund contribution, fund formation | **Introductions** to investors, running pitch sessions |
| Equity stake in the delivery vehicle | Running an investment showcase |
| Investment commitment letters | Follow-on funding as a KPI only |

When it is borderline, quote the tender's own wording. Do not judge on the word
"investment" alone — investor readiness is our core business, so a word-level
rule would delete exactly the work we want.

### Excluded scope types (`avoidType`)

These apply even when "startup" or "accelerator" appears in the title.

- `research-report` — the deliverable is a document: master plans, sector
  studies, benchmarking, manuals
- `policy-consulting` — governance redesign, standardisation, assessment
  framework design
- `export-promotion` — buyer matching, trade missions, export agency work.
  **Running an event does not save it if the purpose is trade** — our work is
  company building, not trade support
- `study-tour` — overseas study trips, cultural visits, site tours, travel and
  accommodation booking
- `event-management` — festivals, exhibitions, award ceremonies, trade fairs,
  where **staging the event is the work**.
  ⚠️ **Exception — demo days, pitch events and investment showcases are in
  scope.** Those are investor readiness, which is core.
- `marketing-comms` — programme promotion, outreach campaigns, video and
  content production. Promoting a startup programme is not running one
- `facilities-other` — facilities and building management, maintenance,
  goods purchase and repair, tax, legal and accounting, cost audit

**Do not exclude on a single word.** "Study", "consulting" and "overseas" turn
up inside perfectly normal programme scopes — needs analysis and tailored
coaching are a normal part of acceleration. Judge the **central purpose**.

**Do not judge from the procurement category code.** Acceleration contracts
have been filed under "research services" and "academic services". Read the
scope of work.

### The two-gate test

Before reaching for an exclusion type, run both gates.

1. Are the beneficiaries **startups, founders or pre-founding teams**?
   (Not the general public, not students, not established SMEs at large.)
2. Is the purpose their **growth, investment readiness or commercialisation**?
   **Running an event is not growth.** Companies have to be recruited, selected
   and put through something, or connected to investors.

If both are yes, the type is `none` — even when the scope also contains
framework design, trade missions or teaching. **Do not judge the whole by a
part.**

If either gate fails, pick from the list above.

⚠️ **Only exclude when you can quote the evidence.** All of the following are
`none`:

- attachments could not be read, so the scope is unknown
- the title merely suggests something
- the type is genuinely ambiguous

**Discarding needs more evidence than keeping.** A tender left on the list can
be filtered out by a person; one that disappears is seen by nobody.

---

## 1. Submission window (5 points) — computed

Days between now and the closing date. Is there time to write a proposal?

| Days remaining | Score |
| --- | --- |
| 14 days or more | 5 |
| 10–13 days | 4 |
| 7–9 days | 3 |
| 4–6 days | 2 |
| 3 days or fewer | 1 |

---

## 2. Contract value (5 points) — computed

| Contract value | Score |
| --- | --- |
| $600K or more | 5 |
| $400K or more | 4 |
| $200K or more | 3 |
| $60K or more | 2 |
| below that | 1 |

A budget that is mostly pass-through — grant money, prizes, vouchers paid
straight through to cohort companies — scores **1 regardless of size**. The
headline number is not what we deliver against.

Value is taken in this order: the cost breakdown in the attachments, then the
tender's allocated budget, then its estimated price.

---

## 3. Dedicated headcount (5 points)

Number of dedicated people the tender demands. Fewer is better — salaried
headcount is what eats the margin.

| People required | Score |
| --- | --- |
| 1 or fewer | 5 |
| 2 people | 4 |
| 3 people | 3 |
| 4 people | 2 |
| 5 or more | 1 |

Only score this when the attachments state a number. "An appropriate team will
be assigned" is not a number — use the middle value (3) and record that it was
not stated.

---

## 4. On-site requirement (5 points)

| Score | Condition |
| --- | --- |
| 5 | **No on-site presence required.** |
| 2 | **One person on site**, and that seat can be filled by hiring. |
| 0 | **On-site presence required** — two or more people, or one that hiring cannot cover. |

- On-site required but the number unstated → **0** (read conservatively)
- No on-site clause anywhere → **5**, recording "not stated"

---

## 5. Relevant track record (5 points)

| Score | Condition |
| --- | --- |
| 5 | Same work, same buying authority, delivered before |
| 4 | Several comparable engagements |
| 3 | One comparable engagement |
| 2 | Adjacent experience only |
| 1 | No relevant experience |

The evidence is `criteria/company-profile.md` plus comparable past awards. If
the profile is empty this criterion is removed from the denominator.

---

## 6. Overall (5 points)

The mean of criteria 1–5, rounded. It exists so that a tender which is mediocre
everywhere does not sit level with one that is excellent on four axes and
unscored on the fifth.
