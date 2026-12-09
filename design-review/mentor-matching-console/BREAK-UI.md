# Break-UI pass: Home and Matching

This pass ran the worst realistic data for each value the Home dashboard and Matching screen render. It covers team rows, the applicant profile panel, result cards and "Why this match". Screenshots are in `break-ui/`.

## How to reproduce

A dev-only dataset switch sits at the bottom centre of the app (`npm run dev`). It sets `?data=` in the URL, so a reload keeps the choice.

| State | URL | What it is |
| --- | --- | --- |
| Demo data | `/` | The normal demo |
| Worst case | `/?data=worst` | Demo copy with the failures spread across rows 1–9 and the top-ranked mentors |
| Empty | `/?data=empty` | No applicant teams, no requests |
| One | `/?data=one` | One team, one request |
| 1,000 rows | `/?data=huge` | 1,000 teams in one unpaginated project |

The fixture is `src/demo-data-worst.js`. It enters through the store (`src/demo-store.js`), the same boundary the demo data uses. Each dataset has its own storage namespace, so switching never touches the demo's saved state. Production builds ignore the parameter.

The worst-case values:

- Row 1 (Kestrel): CEO *Aleksandra Wiśniewska-Kowalczyk*, email *bartholomew.fitzgerald@northwind-industries-holdings.example.com*, 12 sector tags.
- Row 2: company *Halston Rail Marketplace Payments & Treasury Infrastructure GmbH*.
- Row 3: company *Qi*, CEO *Jo*, email *a@b.test*.
- Row 4: CJK name.
- Row 5: *Orchard & Oak \<Beauty\> Co.* with no CEO and no email.
- Row 6: no industry, problem, solution or target.
- Row 7: a 1,200-character pasted problem statement.
- Row 8: Vietnamese diacritics.
- Row 9: a newline inside the company name.
- Mentors: *Quillbank Creative Technologies International Holdings* led by *Christopher Alexander Montgomery III*, a mentor with 12 advice topics and capacity 0, and a one-letter company *L*.

## What broke

| # | Severity | Field | Worst-case value | What happens | Fix |
| --- | --- | --- | --- | --- | --- |
| 1 | Broken | request status on a result card | `Times proposed · awaiting confirmation` at 390px | Status text runs off the right edge of the card and is cut mid-word. The `?` beside it is off-screen | Let the status wrap: `white-space: normal` on `.mc-state` inside `.mc-reqstat`, `min-width: 0` on `.mc-reqwrap`. `App.jsx:1630`, `:1641` |
| 2 | Ugly | team row name | `Halston Rail Marketplace Payments & Treasury Infrastructure GmbH` | Cut off at the row edge with no ellipsis, and the full name can't be read anywhere in the list | `.mc-app .nm` is `display:flex`, which ignores `text-overflow`. Make it `display:block` and add `title={a.company}` on the row. `App.jsx:404`, `:8211` |
| 3 | Ugly | team row CEO | missing | Row reads `— · Beauty, Fashion & Lifestyle …`, an orphaned dash | Omit the CEO and separator when empty. `App.jsx:8213` |
| 4 | Ugly | profile CEO | missing | `CEO —` | Omit the line when empty, as email already does. `App.jsx:8240` |
| 5 | Ugly | profile problem / solution / target | empty | Three headings with nothing under them; the panel looks half-loaded | Show "Not provided" in muted text under an empty section. `App.jsx:8243–8251` |
| 6 | Ugly | profile problem | 1,200-character description | Printed in full; pushes the matching criteria and Run button a full screen down | Clamp to 6 lines with a "Show more" toggle (see decision A) |
| 7 | Ugly | empty project | 0 teams | Left column says "All applicants classified" for a project with no applicants. Main panel says "Pick an applicant team on the left" when there is none | Hide the classify status when the project has no teams. Change the main-panel copy to "This project has no teams yet" with the existing *Add from Team list* link. `App.jsx:8181`, `:8226` |
| 8 | Ugly | counts | 1,004 teams / 1,053 to prepare / 1,000 in sidebar | Rendered `1004`, `1053 left`, `1000`, with no thousands separator | `toLocaleString("en-US")` on counts. `App.jsx:8159`, `:8179`, `:2703`, Home stat `n` |
| 9 | Ugly | Home to-do header at 390px | owner line `Owner: Demo Reviewer <reviewer@example.test>` | "To-do" breaks into `To-` / `do`; the count sits between them | `flex-wrap: wrap` on `.mc-actions-h`, `white-space: nowrap` on its title, owner line to its own row. `App.jsx:932` |
| 10 | Ugly | result card footer at 390px | — | "Why this match" and "View profile" each wrap onto two lines | `white-space: nowrap` on both buttons; reduce the footer's left padding below 860px. `App.jsx:1644` |
| 11 | Fragile | mentor capacity | mentor with `mentorCapacity: 0` | Ranked #1 with no sign it can't take anyone. The per-mentor field is never read; the only capacity check is a global cap behind an exclusion with no checkbox | Decide (B), then either read `mentorCapacity` in the exclusion and add its checkbox, or drop the field |
| 12 | Fragile | investment status | company renamed in Directory | Status is looked up by normalised company **name**, so a renamed mentor loses "Active investment" and gains "No investment record" | Key `INVEST_STATUS` by mentor `id`, not name. `App.jsx:6509`, `demo-data.js:1934` |

## Decisions for you

- **A. Long problem text (#6).** Recommend a 6-line clamp with "Show more" in the profile panel, and the full text in Directory. The panel is context for matching, not the place to read a whole application.
- **B. Mentor capacity (#11).** The README lists capacity as a filter. Recommend wiring the per-mentor `mentorCapacity` into the existing `lowCap` exclusion and exposing it as a checkbox. The other option is to remove the word "capacity" from the README. Either way, the claim and the code should agree.
- **C. Long mentor names in a card title.** *Quillbank Creative Technologies International Holdings* fits on one line at 1440px. It pushes the request status onto a second line, aligned right. This is readable, so I'd leave it. The alternative is to always put status on its own line, which costs a line on every card.

## What held up

- No horizontal page scroll on any dataset at 1440px or 390px. The only element past the edge is #1.
- Long emails (`bartholomew.fitzgerald@…`) wrap at hyphens in the profile panel instead of overflowing.
- Two-line CEO names wrap cleanly in the profile.
- `<Beauty>` and `&` render as literal text, so there is no escaping issue.
- The newline in a company name collapses to a space in rows and titles.
- CJK and Vietnamese names render without clipping, and team-row metadata truncates with an ellipsis.
- Pluralisation is correct at 1: "1 project · 1 team".
- The empty Home shows real empty states ("No upcoming meetings", "No teams registered yet") and the first-run checklist.
- The 1,000-row list opens in ~110 ms (demo: ~20 ms), and selection and search stay under 50 ms. No pagination is needed at this size.
- Matching runs on every dataset and returns 10 cards. No page errors in any state.
- The "Generating summary…" spinner clears within a few seconds, even for a team with no text.

**Not checked:** browser zoom at 200% and RTL (the product has no RTL locale). Dark mode wasn't re-checked with this data; it shares the same layout rules.

## Aside, outside this pass

"Run matching" still carries a ✧ sparkle icon. It's a leftover AI tell from before the unslop pass and worth swapping for a plain icon or none.

## Fixed

All 12 findings are applied, along with decisions A (6-line clamp) and B (per-mentor capacity) and the aside. C stays as it was. After screenshots are in `break-ui/after/`.

| # | Change |
| --- | --- |
| 1 | Request status wraps inside the card (`.mc-reqstat .mc-state` wraps, `.mc-reqwrap` gets `min-width: 0`) |
| 2 | `.mc-app .nm` is `display: block`, so long names end in an ellipsis. The row has `title` with the full name |
| 3 | Row meta joins only the fields that exist: `Beauty, Fashion & Lifestyle / …` with no leading dash |
| 4 | The CEO line is omitted when empty |
| 5–6 | New `ClampText`: "Not provided" for empty fields; 6-line clamp with a "Show more / Show less" button that has `aria-expanded` |
| 7 | With no teams, the classify row is hidden, and the main panel reads "This project has no teams yet." with the Team list link |
| 8 | `toLocaleString("en-US")` on Home stats, the "left" counts and their sentences, and sidebar counts: `1,004`, `1,053 left`, `1,000` |
| 9 | "To-do" no longer breaks. On narrow screens the owner line drops to its own row |
| 10 | "Why this match" and "View profile" don't wrap. Footer padding drops below 860px |
| 11 | `mentorCap(a)` reads each mentor's `mentorCapacity`, defaulting to 3. A new "Exclude mentors at capacity" checkbox with help text. Result cards show "At capacity · n/m", or "Not taking teams" at 0 |
| 12 | `INVEST_STATUS` is keyed by mentor `id`, and `investStatusFor` takes the record. A renamed mentor keeps its status |
| Aside | Sparkle icon removed from "Run matching" |

The README's "filter candidates by … capacity" line is now accurate.

Checked after the fixes:
- All five datasets at 1440px, and Worst case at 390px. No horizontal scroll, nothing past the viewport edge, no page errors.
- Matching returns 10 cards on every dataset that has teams.
- With the capacity box checked, the capacity-0 mentor drops out of the results.
- The demo dataset renders as before.

Also checked: typecheck is clean, lint has 0 errors (9 warnings, all pre-existing; one went away with the unused `normalizeCompanyKey`), and the build passes.

One visible side effect: in Worst case, Quillbank now ranks #1. Its investment status used to be lost when the fixture renamed it, which put it in the "no investment record" penalty. That was bug #12 changing the ranking.
