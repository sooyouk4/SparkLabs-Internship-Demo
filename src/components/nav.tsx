"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import NavIcon from "@/components/nav-icons";
import GlobalSearch from "@/components/global-search";
import Badge from "@/components/ui/Badge";

type SubmenuKind = "projects" | "usage" | "apikeys" | "adminApikeys";

type NavLink = { href: string; label: ReactNode; icon: string; submenu?: SubmenuKind };

const viewGroup: { label: string; links: NavLink[] } = {
  label: "Browse",
  links: [
    { href: "/guide", label: "AI Tools Guide", icon: "guide" },
    { href: "/projects", label: "Projects", icon: "project", submenu: "projects" },
    { href: "/api-keys", label: "API Keys", icon: "apikeys", submenu: "apikeys" },
    { href: "/topup-requests", label: "Top-up Requests", icon: "topup" },
  ],
};

// Administrator menus split in two: screens for reading the numbers, and
// screens for acting on them (approving, issuing, configuring). Keeping them
// apart halves how much of the sidebar is relevant to any one task.
const analyticsGroup: { label: string; links: NavLink[] } = {
  label: "Analytics",
  links: [
    { href: "/", label: "Dashboard", icon: "dashboard" },
    { href: "/usage", label: "Usage", icon: "usage", submenu: "usage" },
    { href: "/subscriptions", label: "Subscriptions", icon: "subscriptions" },
    { href: "/admin", label: "Division Overview", icon: "admin" },
    { href: "/reports", label: "Reports", icon: "reports" },
  ],
};

const opsGroup: { label: string; links: NavLink[] } = {
  label: "Operations",
  links: [
    { href: "/admin/approvals", label: "Pending Approvals", icon: "topup" },
    { href: "/admin/api-keys", label: "API Key Management", icon: "apikeys", submenu: "adminApikeys" },
    { href: "/admin/stale-keys", label: "Stale Key Cleanup", icon: "apikeys" },
    { href: "/admin/activity-log", label: "Activity Log", icon: "reports" },
    { href: "/settings", label: "Settings", icon: "settings" },
  ],
};

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

type NavTeam = { id: string; name: string; count?: number };

// Sub-group labels (token-based / subscription-based / by division). These
// used to be collapsible too, which meant two clicks to reach anything; they
// are now static so expanding "Usage" once reveals everything beneath it.
function NavGroupLabel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-1.5 flex flex-col gap-0.5">
      <span className="flex items-center px-2.5 pb-1 text-[10px] font-semibold tracking-[0.08em] text-[var(--text-faint)] uppercase">
        {label}
      </span>
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  );
}

function ExpandableNavLink({
  link,
  pathname,
  allHref,
  allLabel,
  totalCount,
  teamHrefBase,
  teams,
  extraGroups,
}: {
  link: NavLink;
  pathname: string;
  allHref?: string;
  allLabel?: string;
  totalCount: number | null;
  teamHrefBase: string;
  teams: NavTeam[];
  extraGroups?: { label: string; links: { href: string; label: string }[] }[];
}) {
  const inSection = pathname.startsWith(link.href);
  const [manualOpen, setManualOpen] = useState(inSection);

  // A submenu the user opened by hand stays open until they navigate out of
  // that section. Comparing against the previous value during render is the
  // supported way to reset state from a prop change — an effect would repaint
  // the expanded submenu first and only collapse it afterwards.
  const [wasInSection, setWasInSection] = useState(inSection);
  if (wasInSection !== inSection) {
    setWasInSection(inSection);
    if (!inSection) setManualOpen(false);
  }

  const expanded = inSection || manualOpen;

  return (
    <div className="flex flex-col">
      <div
        className={`relative flex items-center gap-1 rounded-lg text-[13.5px] font-medium transition-colors ${
          pathname === link.href
            ? "bg-[var(--accent-soft)] text-[var(--accent)] before:absolute before:left-0 before:top-1/2 before:-translate-y-1/2 before:h-4 before:w-[3px] before:rounded-r-full before:bg-[var(--accent)]"
            : "text-[var(--text-muted)] hover:text-[var(--text-strong)] hover:bg-[var(--surface-muted)]"
        }`}
      >
        <Link href={link.href} className="flex items-center gap-2.5 px-3 py-[7px] flex-1 min-w-0">
          <NavIcon name={link.icon} />
          {link.label}
        </Link>
        <button
          type="button"
          onClick={() => setManualOpen((v) => !v)}
          className="pr-3 py-2 text-[var(--text-faint)] hover:text-[var(--text-strong)] transition-colors"
          aria-label={`Expand ${link.label}`}
        >
          <ChevronIcon open={expanded} />
        </button>
      </div>
      {expanded && (
        <div className="mt-1 ml-3.5 pl-3 border-l border-[var(--border)] flex flex-col gap-0.5">
          {allHref && allLabel && (
            <Link
              href={allHref}
              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-[13px] transition-colors ${
                pathname === allHref
                  ? "text-[var(--accent)] font-medium"
                  : "text-[var(--text-muted)] hover:text-[var(--text-strong)] hover:bg-[var(--surface-muted)]"
              }`}
            >
              {allLabel}
              {totalCount !== null && <span className="tabular-nums opacity-60">{totalCount}</span>}
            </Link>
          )}
          {extraGroups?.map((group) => (
            <NavGroupLabel key={group.label} label={group.label}>
              {group.links.map((l) => {
                const linkActive = pathname === l.href;
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    className={`flex items-center px-2.5 py-1.5 rounded-md text-[13px] transition-colors ${
                      linkActive
                        ? "text-[var(--accent)] font-medium"
                        : "text-[var(--text-muted)] hover:text-[var(--text-strong)] hover:bg-[var(--surface-muted)]"
                    }`}
                  >
                    {l.label}
                  </Link>
                );
              })}
            </NavGroupLabel>
          ))}
          {teams.length > 0 &&
            (() => {
              const teamLinks = teams.map((t) => {
                const href = `${teamHrefBase}/${t.id}`;
                const teamActive = pathname === href;
                return (
                  <Link
                    key={t.id}
                    href={href}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-[13px] transition-colors ${
                      teamActive
                        ? "text-[var(--accent)] font-medium"
                        : "text-[var(--text-muted)] hover:text-[var(--text-strong)] hover:bg-[var(--surface-muted)]"
                    }`}
                  >
                    <span className="truncate" title={t.name}>{t.name}</span>
                    {t.count !== undefined && <span className="tabular-nums opacity-60 shrink-0">{t.count}</span>}
                  </Link>
                );
              });
              return extraGroups?.length ? <NavGroupLabel label="By Division">{teamLinks}</NavGroupLabel> : teamLinks;
            })()}
        </div>
      )}
    </div>
  );
}

export default function Nav({
  userEmail,
  userName,
  userRole,
  userDepartment,
  isAdmin,
  isExec,
  projectTeams = [],
  usageTeams = [],
  leadTeams = [],
  resetAction,
}: {
  userEmail?: string | null;
  userName?: string | null;
  userRole?: string | null;
  userDepartment?: string | null;
  isAdmin?: boolean;
  isExec?: boolean;
  projectTeams?: { id: string; name: string; count: number }[];
  usageTeams?: { id: string; name: string }[];
  leadTeams?: { id: string; name: string }[];
  resetAction?: () => Promise<void>;
}) {
  const pathname = usePathname();

  // On mobile the sidebar would take half the screen, so it becomes a drawer.
  const [mobileOpen, setMobileOpen] = useState(false);

  const leadGroup: { label: string; links: NavLink[] } | null =
    !isAdmin && leadTeams.length > 0
      ? {
          label: "Division Lead",
          links: leadTeams.map((t) => ({
            href: `/usage/team/${t.id}`,
            label: (
              <>
                {t.name} usage
              </>
            ),
            icon: "usage",
          })),
        }
      : null;
  // Executives do not carry out approvals, key issuance or configuration.
  // Leaving those menus in place would only bounce them off an operator-only
  // screen, so they receive the analytics group alone.
  const execGroup: { label: string; links: NavLink[] } = {
    label: "Executive",
    links: analyticsGroup.links,
  };

  const groups = isAdmin
    ? [viewGroup, analyticsGroup, opsGroup]
    : isExec
      ? [viewGroup, execGroup]
      : leadGroup
        ? [viewGroup, leadGroup]
        : [viewGroup];
  const totalProjects = projectTeams.reduce((sum, t) => sum + t.count, 0);

// When one link is a path prefix of another ("/admin" and
  // "/admin/approvals"), plain prefix matching would highlight both. Only the
  // longest — that is, most specific — matching href is marked active.
  const allHrefs = groups.flatMap((g) => g.links.map((l) => l.href));
  const bestMatchHref = allHrefs
    .filter((href) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`)))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <>
      {/* Mobile top bar. Hidden on desktop, where the sidebar is always visible. */}
      <div className="lg:hidden fixed top-0 inset-x-0 z-40 h-14 flex items-center gap-3 px-4 border-b border-[var(--border)] bg-[var(--surface)]">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          className="-ml-1 p-2 rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-muted)] transition-colors"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
        <span className="text-[14px] font-semibold tracking-[-0.02em] text-[var(--text-strong)]">Northwind Labs</span>
        <span className="text-[10px] font-medium uppercase tracking-[0.09em] text-[var(--accent)]">AI Usage</span>
      </div>

      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/40"
          style={{ animation: "modal-backdrop-in 0.15s ease-out" }}
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        // Tapping a link inside the drawer closes it — otherwise the menu stays
        // over the page it just navigated to. Links live in child components, so
        // the click is caught once here.
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) setMobileOpen(false);
        }}
        className={`fixed lg:static inset-y-0 left-0 z-50 w-[248px] shrink-0 h-full border-r border-[var(--border)] bg-[var(--surface)] flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-16 flex flex-col justify-center px-5 border-b border-[var(--border)]">
        <span className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--text-strong)] leading-none">
          Northwind Labs
        </span>
        <span className="text-[10px] font-medium uppercase tracking-[0.09em] text-[var(--accent)] mt-1 leading-none">
          AI Usage Portal
        </span>
      </div>
      <div className="px-3 pt-3">
        <GlobalSearch />
      </div>
      <nav className="flex flex-col gap-4 p-3 flex-1 overflow-y-auto">
        {groups.map((group) => (
          <div key={group.label} className="flex flex-col gap-0.5">
            <span className="px-3 pb-1.5 text-[10px] font-semibold tracking-[0.09em] text-[var(--text-faint)] uppercase">
              {group.label}
            </span>
            {group.links.map((link) => {
              const active = link.href === bestMatchHref;

              if (link.submenu === "projects") {
                return (
                  <ExpandableNavLink
                    key={link.href}
                    link={link}
                    pathname={pathname}
                    allHref="/projects/all"
                    allLabel="All Projects"
                    totalCount={totalProjects}
                    teamHrefBase="/projects/team"
                    teams={projectTeams}
                  />
                );
              }

              if (link.submenu === "usage") {
                return (
                  <ExpandableNavLink
                    key={link.href}
                    link={link}
                    pathname={pathname}
                    totalCount={null}
                    teamHrefBase="/usage/team"
                    teams={usageTeams}
                    extraGroups={[
                      {
                        label: "Token-based",
                        links: [
                          { href: "/usage/openrouter", label: "OpenRouter" },
                          { href: "/usage/anthropic", label: "Anthropic" },
                          { href: "/usage/openai", label: "OpenAI" },
                          { href: "/usage/gemini", label: "Gemini" },
                        ],
                      },
                      {
                        label: "Subscription-based",
                        links: [
                          { href: "/usage/claude", label: "Claude" },
                          { href: "/usage/chatgpt", label: "ChatGPT" },
                          { href: "/usage/supabase", label: "Supabase" },
                          { href: "/usage/vercel", label: "Vercel" },
                          { href: "/usage/fireflies", label: "Fireflies" },
                        ],
                      },
                    ]}
                  />
                );
              }

              if (link.submenu === "apikeys") {
                return (
                  <ExpandableNavLink
                    key={link.href}
                    link={link}
                    pathname={pathname}
                    totalCount={null}
                    teamHrefBase="/api-keys"
                    teams={usageTeams}
                  />
                );
              }

              if (link.submenu === "adminApikeys") {
                return (
                  <ExpandableNavLink
                    key={link.href}
                    link={link}
                    pathname={pathname}
                    totalCount={null}
                    teamHrefBase="/admin/api-keys"
                    teams={usageTeams}
                  />
                );
              }

              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`relative flex items-center gap-2.5 px-3 py-[7px] rounded-lg text-[13.5px] font-medium transition-colors ${
                    active
                      ? "bg-[var(--accent-soft)] text-[var(--accent)] before:absolute before:left-0 before:top-1/2 before:-translate-y-1/2 before:h-4 before:w-[3px] before:rounded-r-full before:bg-[var(--accent)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-strong)] hover:bg-[var(--surface-muted)]"
                  }`}
                >
                  <NavIcon name={link.icon} />
                  {link.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      {userEmail && resetAction && (
        <div className="p-3 border-t border-[var(--border)]">
          <div className="px-2 mb-1 flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-medium text-[var(--text-strong)] truncate">{userName ?? userEmail}</span>
            {isAdmin && (
              <Badge tone="accent" className="shrink-0">
                {userRole ?? "Administrator"}
              </Badge>
            )}
          </div>
          <div className="px-2 text-xs text-[var(--text-muted)] truncate mb-2" title={userEmail}>
            {userEmail}
            {userDepartment && <span className="text-[var(--text-faint)]"> · {userDepartment}</span>}
          </div>
          {/* This build has no sign-in, so the sign-out control becomes a way to
              discard everything changed during the session and reseed. */}
          <form action={resetAction}>
            <button
              type="submit"
              className="w-full text-left px-3 py-[7px] rounded-lg text-[13.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text-strong)] hover:bg-[var(--surface-muted)] transition-colors"
            >
              Reset Demo
            </button>
          </form>
        </div>
        )}
      </aside>
    </>
  );
}
