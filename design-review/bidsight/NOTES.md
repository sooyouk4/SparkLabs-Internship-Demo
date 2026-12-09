# Bidsight — design pass

Before/after screenshots are in `before/` and `after/`, captured at 1440×900 @2x
from the same script, so each pair shows the same app state. `after-dark/` is
the same six screens with the system set to dark.

| Shot | What it shows |
|---|---|
| `01-list` | Tender list, cards view, two cards expanded |
| `02-detail` | Detail opened on the top tender |
| `03-needs-review` | A tender the screener flagged for a person |
| `04-table` | Table view, all screening columns |
| `05-settings` | Settings, outcome calibration |
| `06-portfolio` | Portfolio matching, by tender |

## Direction

- **Product.** Screens public tenders and tells a small consultancy which ones
  are worth writing a bid for.
- **Character.** Exact, unhurried, slightly bureaucratic — in the good sense of
  a form that is filled in correctly.
- **World.** Procurement paper. Tender notices, reference numbers, cost
  breakdowns, closing dates stamped on a document.
- **Moments.** One chart: score plotted against closing date.
- **Signature.** The tender reference, set in mono, on every card and row.

The accent moved from indigo `#4f46e5` — the violet-blue that comes free with
every template — to ink blue `#1F4FA8`, the colour of an official document.
`brand-600` on white is 7.66:1, so white text on the primary button needed no
darkening.

## What changed, and why

**1. A chart, so the screen has somewhere to put colour.**
The dashboard had no bright element at all. With nowhere for richness to go,
colour had scattered into 36 tinted chips — six per card, one per criterion —
and none of them meant anything. The new rail
([`deadline-rail.tsx`](../../Bidsight/app/components/deadline-rail.tsx)) plots
the two facts the product owns and nothing else shows: how good a tender is
(bar height) and when it shuts (position). The accent marks what you would
actually bid on, so one glance answers the question the list cannot — *are the
good ones about to close?* Today the answer is no, and you can see that without
reading a row.

**2. Five identical stat cards became a filter strip.**
They were five equal boxes with five coloured figures, each a different hue, in
a row — the template shape. They were also controls, not statistics: clicking
one filters the list. They now read as what they do: figure first, label
inline, a lowercase hint underneath, and the selected one marked by a 2px bar
in the accent rather than by colouring its number.

**3. The table stopped being broken.**
Twenty columns at 1440px crushed the title to one word and clipped the scores.
Period and KPI (prose, already in the detail) and Buyer and Notes (one click
away) came out, leaving sixteen; a `table-fixed` layout with explicit widths
gives the title 300px over two lines and each criterion a column wide enough
for its own label. Total and Decision now sit inside the default viewport.

**4. One accent, used where a number is weak.**
Six tinted chips per card said "here are six scores" in six colours. They are
now plain figures under their labels, in neutral ink, with the accent on any
criterion scoring 2 or less — the one thing a reader is looking for. The same
rule replaced the three-band fit colours in Portfolio and the five-band score
pills in the table.

**5. The grade stopped being said three times.**
A card carried its grade in the ring, in a rule down its left edge, and in a
label under the ring, all in the same hue. The label went to neutral ink; the
ring and the rule keep the colour.

**6. Copy that was visibly damaged.**
The screening rationale joined clauses without cleaning their punctuation, so
the detail showed `62%".;`. Quotes were cut where the source document wrapped,
not where the sentence ended, so a card claimed the contract said *"Monthly
progress reporting by"*. Labels echoed their own sentence — *"In scope In
scope."* The contract period was truncated at 70 characters in a panel with
room for 150. All fixed in
[`screening.ts`](../../Bidsight/lib/screening.ts); the flag reason now starts
with a capital, since it is a sentence.

**7. Seventeen uppercase tracked labels.**
`text-[11px] font-bold uppercase tracking-wider` across nine files became
sentence case at 12px, regular weight. Hierarchy comes from size and colour
now, not weight: `font-extrabold` and `font-bold` are gone entirely.

**8. A type scale instead of a type spread.**
Eleven sizes — 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 15, 16, 17 — collapsed
to six: 12, 13, 14, 16, 18, 20. Sixty-one call sites. The score ring's
denominator was at 9px, two steps below the smallest size anyone had chosen;
it is 12 now.

**9. Glyphs that were pretending to be icons.**
`▲` and `▼` carried sorting and expansion in three places, rendered at 8px so
they would not look heavy, in whatever the font happened to have. They are a
`Chevron` component now, 1.5 stroke, the same as every other icon. The `✓`
glyphs became words.

**10. Dead ends on the settings screen.**
The outcome table showed an "Our score" column that was an em-dash on all
twelve rows — a historical award has no score of ours. It renders only when
something has one. Four calibration cards, three reading "— no sample", became
however many have a result.

**11. The rail holds a batch.**
One mark is one tender, and public bodies publish in batches — several tenders
routinely close on the same date. Marks sharing a date are now grouped,
strongest first so the accent is never hidden behind a weak neighbour, and
spread around that date; the bars narrow from 8px to 3px as the busiest day
fills up. Verified by temporarily collapsing four fixture dates onto one day:
five bars stand side by side with no overlap.

**12. The table lets you choose.**
Sixteen columns still scroll past the right edge at 1440, and which four matter
least depends on whether you are chasing deadlines, comparing scores or
reporting on outcomes. Seven columns are now the reader's call, behind a
*Columns* control; the four that are never optional — the tender, days left,
the total and the way into the detail — are not offered, because offering to
hide the tender title is not a real choice. Group headers, separators and
widths are all counted from what is showing, so nothing spans a column that is
no longer there. The choice is kept in `localStorage` — it is a view
preference like a sort order, not demo data, so it lives in the browser rather
than the store and `Reset demo` leaves it alone. Nothing read back from
storage is trusted: anything that is not a known optional column id is
dropped, so a hand-edited value or one written by an older build degrades to
showing the column rather than breaking the table.

**13. Dark.**
The ink ramp inverts rather than being replaced, so every `bg-ink-50`,
`border-ink-200` and `text-ink-900` already in the markup keeps meaning what it
meant. Three things had to stop being literal first: `bg-white` (51 sites)
became `bg-surface`, `text-white` (19) became `text-on-solid` — it sits on ink
and brand fills that both invert — and four hardcoded shadows became tokens
that go to `none` on dark, where depth comes from surface steps instead. The
brand lightens, because ink blue on a dark panel is a smudge; the primary
button becomes an off-white with dark text. The logo is pinned, because a logo
that inverts is a different logo. It follows the system setting with no toggle.

**14. One easing curve.**
`transition-all duration-200` in every interactive element became
`transition-colors duration-150`, and everything that moves uses
`--ease: cubic-bezier(0.22, 1, 0.36, 1)`.

## Still open

- The column choice is per browser, not per person. There are no accounts in
  this demo, so there is nowhere else to put it.
- The rail stops at 28 days. A tender closing in six weeks is invisible there,
  which is right for a work queue and wrong if anyone wants to plan further
  out.
- Dark mode follows the system and cannot be overridden in-app. That is the
  correct default; a user who wants the other one has no way to say so.
