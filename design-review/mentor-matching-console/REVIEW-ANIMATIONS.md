# Animation review: Home and Matching

This review measures every transition and keyframe that runs on Home, Matching, or the shared shell (toasts, dialogs, onboarding, buttons) against the `review-animations` standards. Directory, Admin and the sign-in screen are out of scope. All line numbers refer to `mentor-matching-console/src/App.jsx` as of this review.

The console is a dashboard people sit in for hours, so the bar is crisp and quick, with no decoration.

## Findings

| # | Before | After | Why |
| --- | --- | --- | --- |
| 1 | Score gauge, axis bars, breakdown bars and progress bar animate `width` (`.45s ease`, `.5s ease`, `.5s ease`, `.3s`) at `:782`, `:1683`, `:757`, `:1233` | `transform: scaleX(var(--v))` with `transform-origin: left`, `transition: transform 200ms var(--ease-out)`. The gauge and axis bars could also drop the transition entirely | `width` runs layout on every frame, and 450–500ms is well over the 300ms UI budget. When matching is re-run, all ten cards' gauges slide at once, which is decoration on functional data |
| 2 | Toasts enter with keyframes (`mcToastIn .25s`, `:156`) and are removed from the DOM after 4.2s with no exit (`:6195`) | Entry: a transition with `@starting-style { opacity: 0; transform: translateY(8px) }`. Exit: set a `leaving` flag, run `opacity 0 / translateY(4px)` over 150ms ease-out, then remove | A toast that vanishes in one frame is the jarring change motion is meant to prevent. Toasts stack, so keyframes restart when several arrive together |
| 3 | `.mc-homealert:hover{transform:translateY(-1px)}` at `:926`, with no hover gating; the `(hover:none)` reset at `:1781` doesn't cover it | Delete the lift and keep the border/background step, or wrap it in `@media (hover:hover) and (pointer:fine)` | On touch screens a tap leaves the alert raised. On desktop it's the same "this card floats" signal the interaction pass removed from cards |
| 4 | Onboarding modal uses `mcAuthIn` (`translateY(14px) scale(.98)`) at 240ms (`:1151`, `:1811`) | `animation: mcDialogIn 240ms var(--ease-out)`: `scale(.97)` + opacity, centred | Other dialogs settle in place; this one rises 14px. Two modal entrances in one product. (INTERACTIONS.md says this modal uses `scale(.96)`, but it actually still runs `mcAuthIn`) |
| 5 | Reduced motion turns off every transition and animation, opacity included (`:789`) | Keep the reset, then restore opacity-only fades for dialogs, the tooltip and the toast, e.g. `.mc-notebox{animation:mcFadeIn 160ms ease-out!important}` | Reduced motion means no movement, not no change. Without a fade, dialogs and toasts pop in, which is the abrupt appearance the setting is meant to soften |
| 6 | App root fades in over 350ms on every load (`mcRootIn`, `:153`) | Remove it, or 150ms opacity only | The first 350ms of every visit shows a half-transparent page. A dashboard's first job is to show data at once |
| 7 | Chevrons rotate on the default `ease` at `.15s`/`.18s` (sidenav `:226`, team nav `:295`, matching criteria `:501`); "Why this match" uses 200ms `var(--ease-out)` | All chevrons `transition: transform 200ms var(--ease-out)` | Each one is fine, but four chevrons with three timings read as unrelated controls |
| 8 | Three custom curves: `cubic-bezier(.16,1,.3,1)` (`:153`, `:156`, `:175`, `:506`), `(.22,1,.36,1)` (`:1719`, `:1742`), `(.23,1,.32,1)` (`--ease-out`) | `var(--ease-out)` everywhere | Same intent, three near-identical values. One token makes the next change a one-line edit |
| 9 | First-visit spotlight pulses `box-shadow` in an infinite loop (`:882`) | A `::after` ring that animates `transform: scale(1 → 1.15)` and `opacity` 2–3 times, then stops | Animating `box-shadow` repaints every frame. An endless pulse keeps calling for attention after the user has seen it |
| 10 | `.mc-btn:active{transform:translateY(.5px)}` (`:526`) and `.mc-matchbtn:active{…}` (`:604`) | Delete both | The global `.mc-root button:active` `scale(.97)` (`:177`) has higher specificity, so these rules never apply. Dead rules mislead the next person tuning press feedback |

## Verdict

**Performance**
- #1: four bar types animate `width`. Easy to fix: switch to `transform: scaleX`.
- #9: the spotlight pulse repaints `box-shadow` on a loop.

**Interruptibility and timing**
- #2: toasts are keyframed on entry and have no exit at all.

**Origin, physicality and cohesion**
- #4: the onboarding modal enters differently from every other dialog.
- #7 and #8: chevrons and easing curves use several timings and curves for the same intent.
- #3: the alert lifts on hover, which contradicts the no-lift rule for cards.
- #6: a 350ms fade on every load.

**Accessibility**
- #3: the hover lift isn't gated, so it sticks after a tap.
- #5: reduced motion removes fades as well as movement.

**Missed simplifications:** #6 (remove the load fade) and #10 (dead rules).

### Decision: Block

There is no feel-breaking regression. Easing on the main surfaces is already strong ease-out, nothing starts from `scale(0)`, keyboard actions don't animate, and the tooltip and dialog timings are within budget. The block comes from #1, a layout-property animation with an easy GPU fix, and from #2 and #3. All ten fixes are CSS changes or small edits.

## What held up

- Tooltips: a 350ms delay on cold hover, then instant with no animation once one has been open. They enter at 125ms with `scale(.97)` + opacity, with the origin at the marker.
- Dialogs: the backdrop fades in over 160ms and the box over 200ms `scale(.97)`, centred. Escape closes them with no exit animation, which is right for a keyboard action.
- Button press is `scale(.97)` over 160ms. Rows take a surface step instead of shrinking, and card-sized targets get `scale(.99)`.
- "Why this match": the panel and its chevron share 200ms `var(--ease-out)`. The panel drops 3px, not a full slide.
- The matching criteria panel opens over 200ms with a 4px drop, and closing is instant.
- Loading spinners and pulses keep running under reduced motion, because they are the only sign that work is happening.
- Result cards appear without a stagger after matching. With ten cards re-run several times a day, that's correct.

## Fixed

All ten findings are applied. The decision moves to **Approve**.

| # | Change |
| --- | --- |
| 1 | The score gauge, axis bars and breakdown bars no longer animate, so their values just appear. The progress bar fills with `transform: scaleX()` at 200ms `var(--ease-out)` instead of `width` |
| 2 | Toasts enter through a transition with `@starting-style` (opacity, 8px rise, 200ms). On timeout or click, they take a `leaving` state that fades for 150ms before removal |
| 3 | The alert no longer lifts on hover. Its border darkens instead (150ms `ease`) |
| 4 | The onboarding modal uses `mcDialogIn` 240ms, the same entrance as every other dialog. INTERACTIONS.md is corrected |
| 5 | Under reduced motion, dialogs, the onboarding modal and cold tooltips fade for 160ms, and toasts fade with no movement. Everything else stays off |
| 6 | The root load fade is removed |
| 7 | All four chevrons use `transform 200ms var(--ease-out)` |
| 8 | `cubic-bezier(.16,1,.3,1)` and `(.22,1,.36,1)` are replaced with `var(--ease-out)`. One curve is left in the file |
| 9 | The spotlight ring is a `::after` that scales from 1 to 1.15 and fades, three times, then stops. No `box-shadow` animation |
| 10 | The dead `:active` rules on `.mc-btn` and `.mc-matchbtn` are deleted, along with the now-unused `mcToastIn` and `mcRootIn` keyframes |

Checked in the browser, normal and reduced motion:
- Toasts fade in and out and leave the DOM after the exit. Under reduced motion they only fade.
- Computed styles are as intended:
  - the onboarding and note dialogs run `mcDialogIn` (`mcFadeIn` under reduced motion)
  - the spotlight runs `mc-spotlight-pulse` three times
  - the progress bar transitions `transform`
  - the root has no animation
- Demo data and Worst case still run matching to 10 cards with no page errors or overflow.

Also checked: lint has 0 errors (9 pre-existing warnings) and the build passes.
