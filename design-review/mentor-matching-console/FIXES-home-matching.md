# Fixes for REVIEW-home-matching.md

This covers every finding in the review, including the two LOW items left out of its table.
Screenshots are in `after-a11y/`. A browser script checked each fix (see "Checked" below).

## HIGH

1. **Keyboard access to team rows and Home cards.** Team rows are now `<button>`s with `aria-pressed`. Home cards and to-do items hold lists, so they keep their markup and use a shared `pressable()` helper: `role="button"`, `tabIndex=0`, Enter and Space.
2. **Text contrast.** `--faint` is the lightest text step, so it now reaches 4.5:1 on every surface: light `#6A707F` (4.96:1 on panel, 4.58:1 on page), dark `#8C93A2`. `--muted` went one step darker (`#5A606E`) to keep the hierarchy. `--dim` is now for rules and icons only, and the text that used it moved to `--faint`.
3. **Reduced motion.** The guard now turns off animations as well as transitions. Loading indicators (spinner, skeleton, pulse) keep running because they only fade or spin in place.
4. **AI wording.** Every string claiming a model ran now describes local scoring. Examples: "Score this mentor on its own", "Scoring this mentor…", "Score: N pts", "not the scoring". The classify confirm no longer mentions API cost or tokens.
5. **Start matching first click.** The spotlight now dismisses during bubbling, after the button has acted, so the first click navigates.

## MEDIUM

6. **Help markers.** The `?` is a real `<button>` named "About …". The note is linked with `aria-describedby`, shows on hover, focus or press, and closes with Escape. Its hit area is 25×25.
7. **Live region.** The toast host is always mounted as `role="status"`, and error toasts use `role="alert"`.
8. **Dialogs.** All seven overlay dialogs and the onboarding modal have `role="dialog"`, `aria-modal` and a label. One shared handler gives them Escape, a Tab trap, focus on open and focus return on close. Escape also closes the help panel.
9. **View changes.** `document.title` follows the view, focus moves to the content, and the matching screen has an `<h1>` (visually hidden).
10. **Skip link.** "Skip to content" is the first focus stop and jumps past the sidebar.
11. **iOS input zoom.** Inputs, selects and textareas are 16px below 860px wide.
12. **Repeated button names.** "Why this match" and "View profile" carry the company name in `aria-label`.
13. **Touch hover.** Under `@media (hover:none)` the hover looks reset, and the tap highlight is off.
14. **Signal tags.** Explanations moved from `title` to a focusable tag that shows a hover/focus note and exposes it as a description.

## LOW

15. **Help panel width** uses `100%` instead of `100vw`.
16. **Overscroll.** Help panel, dialogs and onboarding use `overscroll-behavior: contain`.
17. **Leftover red.** The spotlight pulse uses the accent. The onboarding mock buttons are flat accent (no red-to-orange gradient), its tab underlines are ink, and its *Request match* mock is the action red.

## Checked

Puppeteer, 1440×900, light theme:

- First click on Start matching opens Matching.
- Home cards and to-do items expose `role=button`, are focusable, and open on Enter.
- Team rows are `BUTTON`, and Enter selects one.
- A help marker is a `BUTTON` with a name and a description.
- Contrast is 4.96:1 on team-row meta and the industry note.
- Card buttons are named per company.
- The signal tag is focusable and has a description.
- No "AI" claims are left in visible text.
- A dialog opens with focus inside, keeps Tab inside, and closes on Escape.
- One live region is present, along with the skip link and the matching `<h1>`.
- No page errors. Typecheck clean, lint 0 errors.

Not checked in a real environment: reduced-motion rendering, VoiceOver/NVDA speech, touch devices and iOS Safari zoom. These were judged from the declared CSS and markup.
