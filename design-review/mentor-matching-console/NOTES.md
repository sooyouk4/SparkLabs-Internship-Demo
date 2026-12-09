# Mentor Matching Console — design pass

Before/after screenshots are in `before/` and `after/`, captured at 1440×900 @2x
from the same script, so each pair shows the same app state.

| Shot | What it shows |
|---|---|
| `01-home` | Home |
| `02-matching-top` | Matching screen, top of results |
| `03-result-cards` | Result cards for Kestrel Studio |
| `04-why-this-match` | "Why this match" opened on the top card |
| `05-lookalike-card` | Lumen Atelier, the keyword look-alike |
| `06-lookalike-why-open` | Lumen Atelier with its reasoning open *(after only)* |
| `07-dark-mode` | Result cards in dark mode *(after only)* |

## What changed, and why

**1. Modal font.**
The font was set on the app root only; modals render outside it, so they fell
back to the browser's serif. Setting it on the document fixed all seven modals
at once rather than one at a time.

**2. The reason for a match now leads the card.**
Explaining *why* a mentor fits is the product, but it sat behind a faded footer
button and a modal. Each card now opens with a one-sentence rationale, and the
full breakdown expands in place instead of covering the list.

**3. Rationale copy that only states what was measured.**
Once the sentence moved onto the card, it had to be specific and true. The old
line claimed "the operating stage is comparable" — something the engine never
compared. It now names what the mentor works on and claims shared buyers only
when the customer data shows them.

**4. Red means one thing.**
A single colour token carried every emphasis — active menu, tabs, score bars,
links, errors, and the send button — in 122 places, so red stopped meaning
anything. It is now split into roles: indigo for selection and data, neutral
ink for "you are here", red for *Request match* only (the one control that
sends an email), and a separate red for errors.

**5. Three kinds of label, one style each.**
Eleven badge styles shared one row. Labels are now signals (why it's listed),
attributes (what the company is) and status (where things stand), each with a
single look, so the eye finds the two that matter without reading all of them.

**6. Status never looks like a button.**
Request status sat in a pill in the same spot as the *Request match* button.
Status is now a dot and text; a finished setup step renders as status rather
than as a button that still looks clickable.

**7. Sentence case throughout navigation.**
Upper-case top-level menu items beside sentence-case sub-items made the menu
read as two products. Hierarchy now comes from weight and colour.

**8. Score numbers in ink, magnitude in the bar.**
The score changed colour by band, so the eye compared colours instead of values.
Numbers are ink; the bar carries the magnitude in the single data colour.

## Checks

- Automated scan of the matching screen: the only red element is *Request match*.
- A portaled modal now resolves to the app font, not serif.
- No console errors; typecheck clean; lint 0 errors.

## Polish pass

A second pass removed the template habits that were still left. Screenshots are in `after-polish/`.

- **Logo.** The sparkle-in-a-circle mark became a flat glyph: one filled node and one open node joined by a line, for a team and its mentor. The duplicate logo in the Home hero is gone.
- **Sentence-case labels.** Nineteen uppercase, wide-tracked label styles now use sentence case, so the labels read as part of the content.
- **One attribute tag style.** Technology tags dropped their blue outline and now match the industry tags beside them.
- **Accent kept for selection and data.** The breadcrumbs and inline emphasis are now ink rather than blue.
- **Quieter help markers.** The `?` beside a heading stays. The ones on each checkbox row appear only on hover or keyboard focus.
- **Status as text.** "Synthetic demo data", "Saved locally", "Demo" and the to-do count are now a dot and text instead of pills. The duplicate `DEMO` pill in the Home notice is gone.
- **Home figures.** Stat cards are left-aligned at weight 500. The primary button has no coloured shadow and cards no longer lift on hover.
- **Copy.** "PIC:" became "Owner:", dates read "Fri, Dec 11 · 11:00", and uppercase screen names in tour text ("MATCHING", "TEAM LIST") are now sentence case.
