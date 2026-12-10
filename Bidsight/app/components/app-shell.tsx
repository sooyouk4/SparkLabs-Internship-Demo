"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { brand } from "@/lib/brand";

/**
 * The frame every screen sits in: a navigation rail on the left and the page
 * on the canvas beside it. On wide screens the rail is a panel of its own,
 * with the same radius and depth as every other panel; on narrow screens it
 * folds into a bar across the top.
 *
 * Setup has no rail: it is a single path to the first tender list, and a menu
 * would only offer ways out of it.
 */
const NAV = [
  { href: "/", label: "Tenders", icon: IconList },
  { href: "/portfolio", label: "Portfolio", icon: IconGrid },
  { href: "/admin", label: "Companies", icon: IconBuilding },
  { href: "/settings", label: "Settings", icon: IconSliders },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/";
  if (path.startsWith("/onboarding")) return <>{children}</>;

  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <div className="min-h-screen lg:pl-[232px]">
      {/* Wide: a column of the page, not a card on top of it. The rail used to
          float with a margin on all four sides, which made the navigation look
          like one more panel among the panels it navigates to. */}
      <aside
        aria-label="Main"
        className="fixed bottom-0 left-0 top-0 z-30 hidden w-[232px] flex-col border-r border-ink-200 bg-surface p-3 lg:flex"
      >
        <Link href="/" className="flex items-center gap-2.5 px-2 pb-5 pt-2 transition-opacity hover:opacity-70">
          <Mark />
          <span className="leading-tight">
            <span className="block text-[16px] text-ink-900">{brand.name}</span>
            <span className="block text-[12px] text-ink-500">{brand.operator}</span>
          </span>
        </Link>

        <div className="px-2 pb-2 text-[12px] text-ink-500">Workspace</div>
        <nav className="flex flex-col gap-0.5">
          {NAV.map((n) => {
            const on = isActive(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={on ? "page" : undefined}
                className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[14px] transition-colors ${
                  on
                    ? "bg-ink-100 text-ink-900"
                    : "text-ink-600 hover:bg-ink-100 hover:text-ink-900"
                }`}
              >
                <n.icon />
                {n.label}
              </Link>
            );
          })}
        </nav>

        <p className="mt-auto px-2 pb-1 text-[12px] leading-relaxed text-ink-500">
          Public demo. Every tender, agency and person is fictional.
        </p>
      </aside>

      {/* Narrow: a bar across the top */}
      <header className="sticky top-0 z-30 border-b border-ink-200 bg-surface lg:hidden">
        <div className="flex h-14 items-center gap-3 px-4">
          <Link href="/" className="flex shrink-0 items-center gap-2">
            <Mark />
            <span className="text-[16px] text-ink-900">{brand.name}</span>
          </Link>
          <nav className="thin-scroll -mr-4 ml-auto flex gap-1 overflow-x-auto pr-4" aria-label="Main">
            {NAV.map((n) => {
              const on = isActive(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={on ? "page" : undefined}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] ${
                    on ? "bg-ink-100 text-ink-900" : "text-ink-600"
                  }`}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      {children}
    </div>
  );
}

/** A single point inside a crosshair: picking one out. */
export function Mark() {
  return (
    <span
      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg"
      style={{ background: "var(--color-mark-bg)" }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="12" cy="12" r="8.5" stroke="var(--color-mark-fg)" strokeOpacity=".3" strokeWidth="1.5" />
        <circle cx="12" cy="12" r="4.2" stroke="var(--color-mark-fg)" strokeOpacity=".65" strokeWidth="1.5" />
        <circle cx="12" cy="12" r="1.9" fill="var(--color-brand-400)" />
      </svg>
    </span>
  );
}

const ic = {
  width: 18,
  height: 18,
  viewBox: "0 0 18 18",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};
function IconList() {
  return (
    <svg {...ic}>
      <path d="M6.5 4.5h8M6.5 9h8M6.5 13.5h8M3.5 4.5h.01M3.5 9h.01M3.5 13.5h.01" />
    </svg>
  );
}
function IconGrid() {
  return (
    <svg {...ic}>
      <rect x="2.75" y="2.75" width="5" height="5" rx="1.5" />
      <rect x="10.25" y="2.75" width="5" height="5" rx="1.5" />
      <rect x="2.75" y="10.25" width="5" height="5" rx="1.5" />
      <rect x="10.25" y="10.25" width="5" height="5" rx="1.5" />
    </svg>
  );
}
function IconBuilding() {
  return (
    <svg {...ic}>
      <path d="M3.5 15.25V3.75a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v11.5M10.5 7.25h3a1 1 0 0 1 1 1v7M2.25 15.25h13.5M6 5.75h1.5M6 8.75h1.5M6 11.75h1.5" />
    </svg>
  );
}
function IconSliders() {
  return (
    <svg {...ic}>
      <path d="M3 5h6M12 5h3M3 13h3M9 13h6" />
      <circle cx="10.5" cy="5" r="1.5" />
      <circle cx="7.5" cy="13" r="1.5" />
    </svg>
  );
}
