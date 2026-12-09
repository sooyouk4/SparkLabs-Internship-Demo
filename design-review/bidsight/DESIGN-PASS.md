# Bidsight — design pass

The principles from the mentor-matching-console pass, rebuilt in this project's
own conventions. Nothing was copied across: mentor-matching is Vite with one
`App.jsx`, this is Next.js 16 with Tailwind 4, so every rule here lives in
`app/globals.css` tokens, an `@theme` block, or a shared component.

Screenshots: `pass2-light/`, `pass2-dark/` (1440×900 @2x) and `pass2-mobile/`
(390×844 @2x). The earlier pass is in `before/`, `after/` and `after-dark/`;
`NOTES.md` and `REVIEW-dashboard.md` cover it.

---

## 1. Tokens

One light set and one dark set of custom properties. The dark block redefines
the same names after `@theme`, so every `bg-ink-50` and `text-ink-900` already
in the markup inverts without a line of JSX changing.

| | Before | After |
|---|---|---|
| Accent | `#1f4fa8` ink blue | `#3b5bdb` light · `#7c92f3` dark |
| Lightest text | `#6b7484` — **4.28:1** on page, failing | `#646c7b` light · `#959ead` dark |
| Red | the bottom of the score ramp (`#b91c1c`) | off the ramp entirely; `s1` is now burnt orange `#9a3412` |
| Error / deletion | borrowed the score ramp's red | its own role: `--color-danger` `#c82333` / `#f26d7a` |
| Gradients, glows, coloured shadows | — | none; the one `linear-gradient` left is the loading skeleton's sweep, inside a single neutral |
| Borders | mixed | hairlines, `--color-ink-200`, 1px |

**Measured, not assumed.** Every text step against every surface:

| | light worst | dark worst |
|---|---|---|
| `ink-900` | 16.62 | 15.77 |
| `ink-700` | 10.02 | 11.45 |
| `ink-600` | 6.89 | 8.93 |
| `ink-500` | **4.85** | **6.33** |

Accent with text on it: 5.67 light, 6.49 dark. Accent as ink on a card: 7.78 /
8.09. The accent as a chart mark needs only 3:1 and gets 5.67 / 6.10. Error
text on its own tint: 6.16 / 9.03. Steps at `ink-400` and below are used only
for rules, icons and disabled controls, which WCAG exempts, and that rule is
written into the stylesheet header so the next person does not have to guess.

## 2. Type

The comment in `app/layout.tsx` said the project deliberately uses no web font.
Reading it first — as the brief asked — the reason turned out to be specific:
`next/font/google` **downloads at build time**, which would break "npm install
&& npm run dev, nothing else". Self-hosting does not conflict with that, so the
comment was rewritten to record the real constraint rather than removed.

| | Before | After |
|---|---|---|
| Display (headings, figures) | system stack | Geist, weight 560, `-0.014em` |
| Body | system stack | Inter |
| Counts, references, meta | system stack | Geist Mono |
| Loading | — | `font-display: swap`, two faces preloaded |
| Network calls | none | still none — 300 KB of woff2 in `public/fonts/` with their SIL OFL licences |

Small text never takes negative tracking: `.text-[12px]` and `.text-[13px]`
reset `letter-spacing` to 0 whatever they sit inside.

`tabular-nums` is scoped, not global — 34 sites, all of them numbers that line
up in a column: table cells, criterion scores, axis labels, the score inside
the ring. A standalone KPI figure keeps proportional digits, because nothing
sits above or below it to align with.

## 3. Density

| | Before | After |
|---|---|---|
| Tender list | a bordered card per tender, 10px gaps | one surface, hairline between rows |
| Portfolio list | the same | the same |
| Filter strip | five equal cards | one surface, hairline dividers |
| Row hover | border darkens, card lifts on a shadow | a surface step; a row does not lift |

Eleven boxes were being drawn to say "here is a list", and the gaps added more
height than the content did.

## 4. One chart per page

`app/components/deadline-rail.tsx` — score against closing date. The only chart
on the dashboard.

| | Before | After |
|---|---|---|
| Values | on the bar tip when a date holds one tender | same, in the display face |
| Hover | native `title` | a tooltip: 350ms the first time, immediate while the reader keeps moving, cold again after 600ms |
| Hit target | the 3–8px bar itself | a transparent 14px column the height of the plot |
| Screen readers | one `sr-only` sentence per mark | marks are `aria-hidden`; one hidden `<table>` carries tender, score, grade and days |
| Crowded dates | every mark drawn, spreading off the chart | at most five per date, strongest first; the caption says how many it could not draw |

## 5. Labels and copy

Three kinds, one look each:

| Kind | Looks like | Example |
|---|---|---|
| signal | ink fill | the `Demo` marker |
| attribute | hairline chip | `Public body` |
| status | a dot and a word, never a chip | `Needs review` |

A status that looks like a button invites a click that does nothing, so status
lost its border and tint.

Copy was swept for claims the code does not make: no "AI", no model, no
unverifiable figure, no exclamation mark. Every surviving mention of a model is
either a field name, fixture prose, or the explanation panel saying plainly
that hosted models are **absent**.

## 6. Micro-interactions

| | Before | After |
|---|---|---|
| Curve | `cubic-bezier(.22,1,.36,1)` | `cubic-bezier(.23,1,.32,1)`, one token, the only one in the stylesheet |
| Button press | colour only | `scale(.97)` |
| Row press | — | a surface step, no scaling — a full-width row that scales reads as the list jumping |
| Duration | 200ms | 150ms for UI |
| Reduced motion | movement and fades both removed | movement removed, fades kept, press no longer scales |
| Focus ring | drawn outside | inset inside anything that clips: rows, table cells, strip cells |
| Animated properties | mixed | transform and opacity only |

There are no dialogs in this product, so the dialog rule has nothing to apply
to. The `.animate-settle` keyframe is defined for the first one.

## 7. Accessibility

| Check | Result |
|---|---|
| Clickable `div`/`span`/`li` without a role | 0 — every click target is a real `button`, `a`, `select` or `input` |
| Dialogs needing a focus trap | 0 — the two popovers close on Escape and outside click |
| Skip link | added; all four `<main>` elements take `id="main" tabIndex={-1}` |
| Live regions | 6 — a `role="status"` and a `role="alert"` on the dashboard, and one on each of documents, tenants and keywords, mounted ahead of the message |
| Text below 4.5:1 | 0 in either theme |

## 8. Automatic onboarding

Nothing to remove. There is no tour, spotlight, checklist or popup that opens
on its own. `/onboarding` is required first-run setup, not a tutorial — it
collects the workspace profile the screener scores against. Deleting it would
break the screening rules and land a new user on an empty table, so it stays.

---

## What the worst-case data broke

Each case was built by temporarily replacing `lib/demo-data/notices.ts`,
rebuilding, measuring, then restoring from a byte-for-byte backup. The restore
was verified with `cmp`.

| Case | Found | Fixed |
|---|---|---|
| 84-character unbreakable string, 200-character title, Korean title | nothing | — |
| Budget of 999,999,999 | `fmtMoney` stopped at millions and printed `$1000M` | billions added |
| Every field empty | the title line vanished entirely, so the row read as a rendering fault | `tenderName()` → "Untitled tender", wired into all six places a tender names itself |
| 1,000 rows | 826 tenders shared closing dates; the spread pushed bars past the plot and gave the page a horizontal scrollbar | at most five marks per date, and the groups at day 0 and day 28 lean inward |
| Single row | nothing | — |
| Empty | nothing — the empty state names each active filter with a way to drop it | — |

Two more defects came out of the viewport sweep rather than the data:

- The `sr-only` table added in step 4 stretched the document to **860px at a
  375px viewport**. `sr-only` clips a block, but a table box sizes to its
  content whatever width it is given. It needed a clipped wrapper.
- `inset-ring`, used as a hook name for the focus rule, is a **real Tailwind 4
  utility**. It drew a 1px ink ring around every filter cell. Both hooks are
  data attributes now (`data-inset-focus`, `data-no-press`).

And two from the long-value case:

- The criterion column headers were cut by 3–5px at 54px wide. Now 62.
- The outcome `<select>` clipped "Proposal in preparation" — a native select
  truncates without an ellipsis. The rail went 176 → 204, the column 136 → 164.

## Verification

| Check | Result |
|---|---|
| `tsc --noEmit` | passes |
| `eslint` | passes |
| `npm run build` | compiles |
| Horizontal overflow — 4 pages × {390, 1440} × {light, dark} | none |
| Console errors on those 16 loads | none |
| Layout shift, Slow 4G, cache disabled, 1440px | `/` CLS 0.0001 · `/portfolio` 0 · `/settings` 0 |
| Layout shift, same, 390px | 0 on all three |
| Worst-case data: long, missing, empty, single, 1,000 | no overflow, no console errors |
| Fixture restored after the stress runs | byte-for-byte identical (`cmp`) |
| Text contrast, both themes, every surface | worst 4.85 (light), 6.33 (dark) |
| Uppercase tracked labels | 0 |
| Literal `bg-white` in markup | 0 |
| Easing curves defined | 1 |
| Red outside errors and deletion | 0 |

Layout shift was measured from the browser's own `layout-shift` entries with
the cache disabled and the network throttled to Chrome's Slow 4G profile. No
other performance claim here is quantitative, because nothing else was
measured.

## Still open

1. The rail stops at 28 days, and at five marks per closing date. Both are
   right for a work queue and wrong for anyone planning further out or working
   a feed where whole weeks share a deadline. The hidden table has every row;
   the chart does not.
2. Dark mode follows the system with no in-app override.
3. The column choice is per browser, not per person — there are no accounts in
   this demo.
4. `prettier` was run on four files during the earlier pass and is not a
   project dependency. Line widths across touched and untouched files were
   compared (186–216 in both groups) and no inconsistency was introduced, but
   the project still has no formatter of its own.
