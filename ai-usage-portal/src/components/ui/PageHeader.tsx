import { ReactNode } from "react";

/**
 * A subtitle here almost always does two jobs: it states where the figures on
 * the page come from, then qualifies that with a caveat, an exception or a
 * second source. Weight is fixed across the app, so the split between the two
 * is carried by ink instead — the statement at full strength, what qualifies
 * it a step down.
 *
 * The separators below are the ones these lines actually use. A subtitle with
 * none of them is a single statement and stays in one tone; a caller that
 * needs a different split passes its own markup instead of a string.
 */
const SPLITS = [", plus ", ", and ", ", from ", ", along with ", ". "];

function splitSubtitle(text: string): [string, string] | null {
  // The earliest separator wins, not the first one listed: the lead clause is
  // whatever comes before the line's first turn, whichever turn that is.
  let at = -1;
  for (const sep of SPLITS) {
    const i = text.indexOf(sep);
    // A separator in the last few words leaves a tail too short to be worth
    // setting apart, and one at the very start leaves nothing to lead with.
    if (i > 12 && i < text.length - 16 && (at === -1 || i < at)) at = i;
  }
  if (at === -1) return null;
  // Every separator is one mark followed by a space, so the mark stays with
  // the clause it belongs to and the line still reads exactly as written.
  return [text.slice(0, at + 1), text.slice(at + 2)];
}

export default function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  const parts = typeof subtitle === "string" ? splitSubtitle(subtitle) : null;

  return (
    <div className="flex flex-col sm:flex-row items-start sm:justify-between gap-3 sm:gap-6 pb-1">
      <div className="min-w-0">
        <h1 className="text-xl text-[var(--text-strong)]">{title}</h1>
        {subtitle && (
          <p className="text-md leading-relaxed text-[var(--text-muted)] mt-1.5 max-w-3xl">
            {parts ? (
              <>
                <span className="text-[var(--text-strong)]">{parts[0]}</span> {parts[1]}
              </>
            ) : (
              subtitle
            )}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
