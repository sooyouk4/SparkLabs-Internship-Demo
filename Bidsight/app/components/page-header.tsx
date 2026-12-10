import Link from "next/link";

/**
 * The title of a screen: a 28px heading, one line under it, and the screen's
 * own actions on the right. Navigation lives in the rail, so the header no
 * longer carries a logo or a way back.
 */
export default function PageHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  /** The screen's own actions. */
  right?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end gap-x-6 gap-y-3 px-6 pb-2 pt-8">
      <div className="min-w-0">
        <h1 className="text-[28px] font-semibold leading-tight text-ink-900">{title}</h1>
        {subtitle && <p className="mt-1 text-[14px] text-ink-500">{subtitle}</p>}
      </div>
      {right && <div className="ml-auto flex flex-wrap items-center gap-2">{right}</div>}
    </header>
  );
}

/**
 * A second way back at the very bottom.
 * The settings screen is long, and whoever reaches the end should not have to
 * scroll back up.
 */
export function BackToDashboard() {
  return (
    <div className="pt-2 text-center">
      <Link
        href="/"
        className="inline-block rounded-lg border border-ink-200 bg-surface px-4 py-2 text-[12px] font-semibold text-ink-600 transition hover:border-ink-300 hover:bg-ink-50 hover:text-ink-900"
      >
        ← Back to the tender list
      </Link>
    </div>
  );
}
