# Interaction pass: Home and Matching

A review of press, hover, tooltip and dialog behaviour against the `emil-design-eng` guidelines.
The console is a dashboard people use for long stretches, so the target was crisp and quick, with no decoration.

| Before | After | Why |
| --- | --- | --- |
| Help notes appear the moment the pointer touches a `?` | The first note waits 350 ms; once one has been open, the next opens at once with no animation | Brushing past a marker no longer flashes a note, and scanning a row of markers still feels instant |
| Keyboard focus on a `?` shows the note | Unchanged, still immediate | Focus is deliberate, so a delay would only slow keyboard users |
| Note bubble pops in with no motion, from nowhere | `opacity 0 → 1` and `scale(.97) → 1` over 125 ms `cubic-bezier(.23,1,.32,1)`, with `transform-origin` set to the marker's position | The note grows out of the thing that opened it |
| Dialogs (7 confirm/edit boxes) appear with no transition | Backdrop fades in over 160 ms; the box settles from `scale(.97)` over 200 ms ease-out, centred | Without any transition a dialog reads as a glitch; a modal has no trigger to grow from, so it stays centred |
| Onboarding modal enters from `scale(.7)` over 400 ms | `scale(.97)` + opacity over 240 ms ease-out, the same entrance as the other dialogs (corrected in the animation review) | Starting at 70% looks like it comes out of nowhere and makes the user wait |
| Each onboarding preview runs its own pop animation after the modal | The previews arrive with the modal | One entrance per container; the second wave read as the page still loading |
| "Why this match" panel: `ease` 220 ms; chevron: `ease` 200 ms | Both use 200 ms `cubic-bezier(.23,1,.32,1)` | The panel and its chevron move as one action |
| Team rows (now `<button>`s) shrink to `scale(.97)` on press with every other button | Rows take a surface step on press instead of scaling | A full-width list row that shrinks looks like the list jumped |
| Home cards and to-do items have no press feedback | `scale(.99)` on press, 160 ms ease-out | Card-sized targets confirm the press without visibly shrinking |
| Team rows and result cards gain a shadow on hover | No hover shadow | A lifting shadow says "this whole card is a button"; result cards aren't, and rows already take a background step |

## Left as they are

- **Button press `scale(.97)`.** Already global and already on a strong ease-out.
- **Toasts.** Rare, keyframed 250 ms. Not triggered often enough for keyframe restarts to show.
- **App load fade (350 ms).** The one entrance on load.
- **No animation on keyboard-only actions.** Escape closes at once and the Tab trap moves focus without motion.
- **Reduced motion.** Every new animation above is covered by the existing reduced-motion guard. Under that setting, notes and dialogs appear without motion.

## Checked in the browser (1440×900)

- Cold hover on a `?`: no note at 100 ms, note at 500 ms with `mcTipIn` and an origin at the marker.
- Moving straight to the next `?`: note at 30 ms, marked instant, no animation.
- Keyboard focus: note immediate.
- Dialog: backdrop `mcFadeIn`, box `mcDialogIn` 0.2 s; Escape closes.
- Team row hover: no box-shadow.
- No page errors. Typecheck clean, lint 0 errors.
