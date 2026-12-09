import Link from "next/link";
import { brand } from "@/lib/brand";

/**
 * Shared header for the screens that are not the dashboard.
 *
 * These are places you pass through rather than arrive at, so there are two
 * ways back — the logo and the button. Clicking a logo to go home is a habit;
 * "Tender list" is for anyone who does not have it.
 *
 * Nothing wraps: on a narrow window the button used to fold below the fold,
 * which read as having no way back.
 */
export default function PageHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  /** Anything extra on the right — view switches, admin links. */
  right?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-ink-200 bg-surface/85 backdrop-blur-xl">
      {/*
        Height and padding match the dashboard header exactly. A header that
        shifts between screens makes them look like different tools.
      */}
      <div className="flex h-14 items-center gap-4 px-6">
        <Link
          href="/"
          title={`${brand.name} tender list`}
          className="flex shrink-0 items-center gap-2.5 transition hover:opacity-70"
        >
          <Mark />
          <div className="leading-tight">
            <span className="tight block text-[16px] font-semibold text-ink-900">
              {brand.name}
            </span>
            <span className="hidden text-[12px] text-ink-500 sm:block">
              {brand.tagline}
            </span>
          </div>
        </Link>

        <span className="h-6 w-px shrink-0 bg-ink-200" />

        {/* Where you are. Detail goes in the tooltip — four stacked lines in a
            header is heavy. */}
        <div className="min-w-0" title={subtitle}>
          <h1 className="truncate text-[14px] font-medium text-ink-800">
            {title}
          </h1>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {right}
          <Link
            href="/"
            className="shrink-0 whitespace-nowrap rounded-lg border border-ink-200 bg-surface px-3 py-2 text-xs font-semibold text-ink-700 transition hover:border-ink-300 hover:bg-ink-50"
          >
            ← Tender list
          </Link>
        </div>
      </div>
    </header>
  );
}

/** The same crosshair as the dashboard logo, at the same size. */
function Mark() {
  return (
    <span
      className="grid h-8 w-8 place-items-center rounded-lg"
      style={{ background: "var(--color-mark-bg)" }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <circle
          cx="12"
          cy="12"
          r="8.5"
          stroke="var(--color-mark-fg)"
          strokeOpacity=".3"
          strokeWidth="1.5"
        />
        <circle
          cx="12"
          cy="12"
          r="4.2"
          stroke="var(--color-mark-fg)"
          strokeOpacity=".65"
          strokeWidth="1.5"
        />
        <circle cx="12" cy="12" r="1.9" fill="var(--color-brand-400)" />
      </svg>
    </span>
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
        className="inline-block rounded-lg border border-ink-200 bg-surface px-4 py-2 text-xs font-semibold text-ink-600 transition hover:border-ink-300 hover:bg-ink-50 hover:text-ink-900"
      >
        ← Back to the tender list
      </Link>
    </div>
  );
}
