# Layout shift: Home and Matching

Every page and flow was loaded on Slow 4G with the cache off, at 390×844 and 1440×900, using the `fix-layout-shift` skill's `shifts.cjs`. The config is in `layout-shift/shifts.config.cjs`. Five targets were measured:

- `/` (first visit)
- `/?data=worst`
- returning visit to Home (tours already seen)
- opening a project in Matching
- running a match and opening "Why this match", on both the demo and the worst-case data

On the throttled Vite dev server the app takes about 32 seconds to load, because Vite serves every module separately. That's a dev-server artifact, not a production number. The timestamps below are measured from navigation.

Raw reports:
- `layout-shift/before-pages.md` (pages, before the fixes)
- `layout-shift/before-flows.md` (flows, before the fixes)
- `layout-shift/after.md` (pages and flows, after the fixes)

## What moved

| # | Severity | Where | What moved | Cause | Fix |
| --- | --- | --- | --- | --- | --- |
| 1 | Mis-tap | Home, both widths, every load | Stat cards up 159px, then the card grid down 199px, about 20ms after the first render. Home cards are click targets | The first render used empty `requests`/`matches` and the demo cohorts. The store's async load then returned the saved rows: the "New here?" checklist disappeared and the To-do list appeared above the grid | The first render reads the store synchronously (`readInitialState()`, `demo-store.js:76`; `BOOT()`, `App.jsx:101`; state initialisers for alumni, cohorts, matches, requests) |
| 2 | Jump | Sidebar, desktop, every load | The sidebar's bottom block grows 24px and moves up | The storage badge changes from "Loading…" to "Saved locally", which is wider and wraps the tool row | All three labels are stacked in one grid cell, and the inactive ones use `visibility:hidden`, so the badge always has its widest width (`.mc-stacklabels`, `App.jsx:1784`, `:7831`) |
| 3 | Jump | Matching profile panel, desktop | Sector tags and contact details drop 34px about 0.7s after a team is selected | The one-line summary replaces the one-line "Generating summary…" placeholder and usually takes 2–3 lines | Reserve three lines for the summary (`.mc-prof .tagline{min-height:calc(3 * 1.5em)}`, `App.jsx:466`) |

**Not counted as shifts (Hard Rule 3):**
- The sidebar's Matching submenu opens, pushing the groups below it down 284px.
- The main area moves 300px right when the division list opens, and back when the project opens. On mobile it's 134px down.

Each of these lands at the moment the flow clicks Matching, the division, or the project. The tool flags them as "load" only because the clicks are scripted (`el.click()` doesn't set `hadRecentInput`).

## What changed and why

**1. The first render reads the store.** The demo store is localStorage behind an async API, which is a leftover from the hosted backend it replaced. The app rendered with empty requests and matches, then redrew Home when the promises resolved a frame later. That one redraw moved the stat cards and every card below them. Now `readInitialState()` reads the same four tables the async load will return, and the state initialisers start from them. When the async load lands it sets identical data, so nothing moves.

Trade-off: the first render now does four synchronous `localStorage` reads. On the 1,000-row fixture that measured 3–5ms per call in desktop Chrome.

**2. The storage badge keeps one width.** "Loading…", "Saved locally" and "Not persisting" sit in the same grid cell, and only the current one is visible. Hidden labels are `aria-hidden`, so screen readers read only the current state.

Trade-off: the badge is always as wide as "Not persisting".

**3. Space for the summary.** The panel now reserves three lines for the summary, and summaries rarely need more. When a summary is one line, two lines of blank space stay under it.

None of the fixes hide, fade or delay content.

## Interaction checks

- **Dialogs:** none sets `overflow:hidden` on the body, so opening one never removes the scrollbar or moves the page.
- **Toasts:** they're fixed overlays and don't push content.
- **Hover:** no hover state adds a border or bold text.
- **Prepare matching data / Classify applicants:** the progress text changes inside a full-width button, so nothing around it moves.
- **Request match → status label:** this changes at the moment of the click, which is expected.
- **Run matching:** the loading state and the 10 cards replace each other without a measured shift on either dataset.

## What couldn't be fixed here

Nothing. Every cause was in this code.

## Before / after CLS on load

| Page | Mobile before | Mobile after | Desktop before | Desktop after |
| --- | --- | --- | --- | --- |
| `/` (first visit) | 0.077 | 0 | 0.120 | 0 |
| `/?data=worst` | 0.082 | 0 | 0.120 | 0 |
| Home, returning visit | 0.077 | 0 | 0.058 | 0 |

The Matching flows still show CLS 0.143 on mobile and 0.173 on desktop, before and after. That total is entirely the click-driven navigation described above. Every shift that wasn't a click (#1 to #3) is gone in the after run.

Also checked: demo, worst-case and empty data still render with no page errors, matching returns 10 cards, lint has 0 errors (9 pre-existing warnings), and the build passes.

**Videos:** the recordings are about 60 MB, too large to keep in this folder. They're in the scratchpad (`out/layout-shift/{before,before-flows,after}/`), with a side-by-side player at `out/layout-shift/compare/index.html`.

## Re-run after the design pass

After the redesign (DESIGN-PASS.md), everything was measured again with the same conditions. Two empty-data and 1,000-row pages were added to the routes (config: `layout-shift/rerun.config.cjs`, reports: `layout-shift/after-redesign.md`, `layout-shift/after-redesign-fix.md`).

| # | Severity | Where | What moved | Cause | Fix |
| --- | --- | --- | --- | --- | --- |
| 4 | Mis-tap | Home, `?data=empty`, first visit, both widths | The figure strip (three cells open Meetings) and everything below it, 159px up | The "New here?" checklist renders on the first frame, then the header tour starts in an effect, and the checklist unmounted while the tour was active | The checklist stays mounted during the tour, hidden with `visibility:hidden`, `aria-hidden` and `inert`, so it keeps its space (`OnboardChecklist`, `App.jsx`) |

Trade-off: during the first-visit tour there's an empty block where the checklist sits. It reappears in place when the tour closes.

| Page | Mobile | Desktop |
| --- | --- | --- |
| `/` | 0 | 0 |
| `/?data=worst` | 0 | 0 |
| `/?data=empty` | 0.078 → 0 | 0.036 → 0 |
| `/?data=huge` | 0 | 0 |
| Home, returning visit | 0 | 0 |

The self-hosted fonts (Geist, Inter) caused no measured shift: the strip and lists reserve their size, and the fallback swap happens before the first measured frame on this connection. The Matching flows are unchanged (0.144 mobile, 0.176 desktop), and all of that is still the click-driven navigation described above.

**Later change:** the first-visit checklist, the automatic header tour, per-screen guides, the Start matching spotlight and the idle nudge were all removed. The tour and screen guides now open only from the Tutorials menu. Shift #4 can no longer happen, because nothing appears or disappears on Home after the first render.
