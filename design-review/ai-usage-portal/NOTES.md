# AI Usage Portal — design pass

Before/after screenshots are in `before/` and `after/`, captured at 1440×900 @2x
from the same script (`shoot.mjs`), so each pair shows the same app state and
the same seeded data.

| Shot | What it shows |
|---|---|
| `01-dashboard` | Dashboard — the month chart and the stat row |
| `02-usage-claude` | Claude usage, seats and the time-saved table |
| `03-approvals` | Pending approvals, emergency issue at the top |
| `04-divisions` | Division overview table and model usage per project |
| `05-api-keys` | API keys for one division |
| `06-reports` | Monthly report and the reconciliation form |

## Direction

- **Product.** Tracks what a company spends on AI tools and who is spending it,
  so Business Support can approve keys and keep spend inside its limits.
- **Character.** Settling, plain, slightly administrative — a ledger that gets
  signed off at the end of each month.
- **World.** The monthly close. Corporate card statements, billing periods,
  reconciliation, an approval stamp.
- **Moments.** One chart: cumulative spend across the billing month, actual to
  today, the run rate carried on after it, last month's final total as a line.
- **Signature.** The billing period — `2026-12` — set in mono wherever money is
  counted.

The accent moved from `#2f6bf6`, the blue that comes free with every template,
to ledger green `#1C6B4C`. It reaches 6.45:1 against white, so the primary
button needed no darkening. Because green became the accent, the old
green-good / red-bad pair had to go: spend moving up or down is not good or bad
on its own, so movement is now read from the number, and red is kept for the one
thing that should stop someone — a breached limit or an unreviewed emergency key.

## What changed, and why

**1. The hero was a gradient panel; it is now the chart.**
A blue-to-navy gradient carried the two biggest numbers on the screen and a
decorative sparkline with no axis. The gradient was the brightest thing in the
product and it showed nothing. It is replaced by
[`month-close-chart.tsx`](../../ai-usage-portal/src/components/month-close-chart.tsx),
which answers the question the screen exists for — *is this month going to land
above or below the last one?* The solid line is what has actually been spent,
the dashed line is the same run rate carried to month end, and the hairline is
last month's total. The accent is spent on the forecast point alone, because
that is the only mark anyone decides from.

**2. The headline figure was not true.**
The old hero compared month-to-date against a whole previous month and announced
"API spend is down 71% on last month" on day 9 of 31, in a month running
completely normally. It now compares like for like — forecast $2,860 against
last month's $2,830, about +1%.

**3. Colour left the chrome.**
Six rainbow chart colours became one accent plus neutral steps, so a model
breakdown is read from order and length instead of hue. 119 Tailwind stock-hue
classes (amber, emerald, red) were replaced by ramp tokens, and the neutral ramp
itself was tinted from blue toward paper. Service-name badges gave up the accent;
`Block`, a toggle with `Unblock` sitting beside it, gave up its red.

**4. Type stopped shouting.**
13 arbitrary font sizes collapsed to four steps. 68 `uppercase` labels with
letter-spacing became sentence case. 100 of 115 `font-semibold` dropped to 500 —
hierarchy now comes from size and colour. The body's `letter-spacing: -0.011em`
was removed, since it was tightening 11px labels.

**5. One date format.**
`12/1/2026, 10:00:00 PM` sat next to `2026-12` in the same tables. Everything
goes through [`format-datetime.ts`](../../ai-usage-portal/src/lib/format-datetime.ts)
now: `2026-12-08 22:10`, no seconds, largest unit first.

## What was left alone, and why

- **The typeface.** The demo must run with no outbound requests, so a web font
  could not be loaded and no licensed file was available to bundle. The system
  stack stays. This is a constraint, not a choice.
- **Emoji in notification bodies.** `app/projects/actions.ts` prefixes chat
  notifications with 📋 and 🚨. Those strings never render in the interface;
  a leading emoji is ordinary for that medium.
- **Sections and their order.** No feature was added or removed. The forecast
  moved from a stat card into the chart header, and the subscriptions total moved
  from the old hero into the card the forecast vacated.
