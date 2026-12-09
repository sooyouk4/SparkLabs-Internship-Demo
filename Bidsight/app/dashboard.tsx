"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { DashboardRow } from "@/lib/types";
import { SYNTHETIC_NOTICE, brand } from "@/lib/brand";
import NoticeCard, { type ReviewPatch } from "./components/notice-card";
import TableView from "./components/table-view";
import DeadlineRail from "./components/deadline-rail";
import {
  Help,
  STATUS_OPTIONS,
  Select,
  dday,
  fmtMoney,
  gradeOf,
  scoreTone,
} from "./components/ui";

type SortKey = "score" | "deadline" | "budget";

const SORTS: { value: SortKey; label: string }[] = [
  { value: "score", label: "Highest score" },
  { value: "deadline", label: "Closing soonest" },
  { value: "budget", label: "Largest value" },
];

export default function Dashboard({
  initialRows,
  tenant,
  isOperator = false,
  viewingAs = false,
  feedRemaining = 0,
}: {
  initialRows: DashboardRow[];
  /**
   * Which workspace this list belongs to. The same screen shows a different
   * list per workspace, so **it has to say which one** — otherwise you can read
   * another company's list as though it were yours.
   */
  tenant: { id: string; name: string };
  /** Show the operator-only controls. `/admin` enforces this server-side too. */
  isOperator?: boolean;
  /** Currently looking through a portfolio company's eyes. */
  viewingAs?: boolean;
  /** How many tenders are left in the simulated feed. */
  feedRemaining?: number;
}) {
  const [rows, setRows] = useState(initialRows);
  const [q, setQ] = useState("");
  const [onlyRelevant, setOnlyRelevant] = useState(true);
  const [includeExpired, setIncludeExpired] = useState(false);
  /**
   * Minimum grade. This used to be a "minimum total" slider from 0 to 30, which
   * was both hard to land on 17 and meaningless — **nobody knew what 17 meant.**
   * What people want is "recommended and above". Grades are already used
   * everywhere else on screen, so there is nothing new to learn.
   *
   * Filtering is on the **ratio**, not the total, because the maximum is not
   * always 30 — unscored criteria leave the denominator.
   */
  const [minGrade, setMinGrade] = useState(0);
  /** Closing within a week — switched on from the summary above. */
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [needsReviewOnly, setNeedsReviewOnly] = useState(false);
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState<SortKey>("score");
  const [view, setView] = useState<"card" | "table">("card");
  const [busy, setBusy] = useState<{
    tone: "info" | "error" | "ok";
    text: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [remaining, setRemaining] = useState(feedRemaining);
  const searchRef = useRef<HTMLInputElement>(null);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (onlyRelevant) p.set("onlyRelevant", "1");
    if (includeExpired) p.set("includeExpired", "1");
    if (status) p.set("status", status);
    return p.toString();
  }, [q, onlyRelevant, includeExpired, status]);

  useEffect(() => {
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const json = await (await fetch(`/api/notices?${query}`)).json();
        if (json.rows) setRows(json.rows);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [query]);

  // `/` focuses the search box — this is a list you scan constantly, so the
  // keyboard is faster.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "Escape" && document.activeElement === searchRef.current) {
        setQ("");
        searchRef.current?.blur();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const sorted = useMemo(() => {
    // Grade and urgency are filtered **here** rather than server-side: grade is
    // a ratio, which a minimum-total query cannot express exactly.
    const copy = rows.filter((r) => {
      if (minGrade > 0) {
        const pct =
          r.total !== null && r.max_possible ? r.total / r.max_possible : -1;
        if (pct < minGrade) return false;
      }
      if (urgentOnly) {
        const d = dday(r.closes_at);
        if (d === null || d < 0 || d > 7) return false;
      }
      if (needsReviewOnly && !r.needs_review) return false;
      return true;
    });
    copy.sort((a, b) => {
      if (sort === "deadline")
        return (dday(a.closes_at) ?? 9999) - (dday(b.closes_at) ?? 9999);
      if (sort === "budget") {
        const ba =
          a.budget_estimate ?? a.budget_amount ?? a.estimated_price ?? 0;
        const bb =
          b.budget_estimate ?? b.budget_amount ?? b.estimated_price ?? 0;
        return bb - ba;
      }
      const pa =
        a.total !== null && a.max_possible ? a.total / a.max_possible : -1;
      const pb =
        b.total !== null && b.max_possible ? b.total / b.max_possible : -1;
      return pb - pa;
    });
    return copy;
  }, [rows, sort, minGrade, urgentOnly, needsReviewOnly]);

  /**
   * Sorting by score groups by grade.
   *
   * The point of the tool is picking things out, and "2 strong recommends, 3
   * worth reviewing" feeds a decision in a way a flat list does not.
   */
  const groups = useMemo(() => {
    if (sort !== "score")
      return [{ label: null as string | null, rows: sorted }];
    const order = [
      "Strong recommend",
      "Recommend",
      "Worth reviewing",
      "Not recommended",
      "Not screened",
    ];
    const map = new Map<string, DashboardRow[]>();
    for (const r of sorted) {
      const g = gradeOf(r.total, r.max_possible).label;
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(r);
    }
    return order
      .filter((g) => map.has(g))
      .map((g) => ({ label: g, rows: map.get(g)! }));
  }, [sorted, sort]);

  /**
   * The same title can appear more than once — separate lots of one programme,
   * or a re-issue. Flagged, never merged: they may genuinely be different, and
   * merging on a guess loses one of them.
   */
  const titleCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.title, (m.get(r.title) ?? 0) + 1);
    return m;
  }, [rows]);

  const stats = useMemo(() => {
    const urgent = rows.filter((r) => {
      const d = dday(r.closes_at);
      return d !== null && d >= 0 && d <= 7;
    }).length;
    const recommended = rows.filter(
      (r) =>
        r.total !== null && r.max_possible && r.total / r.max_possible >= 0.7,
    ).length;
    const flagged = rows.filter((r) => r.needs_review).length;
    const going = rows.filter((r) => r.status === "go").length;
    const budgetSum = rows
      .filter((r) => r.status === "go")
      .reduce(
        (a, r) =>
          a + (r.budget_estimate ?? r.budget_amount ?? r.estimated_price ?? 0),
        0,
      );
    return {
      total: rows.length,
      urgent,
      recommended,
      flagged,
      going,
      budgetSum,
    };
  }, [rows]);

  const reload = useCallback(async () => {
    const listed = await (await fetch(`/api/notices?${query}`)).json();
    if (listed.rows) setRows(listed.rows);
  }, [query]);

  const patchReview = useCallback(
    async (noticeId: string, patch: ReviewPatch) => {
      // Optimistic, then reconciled from the server response — an override or a
      // cleared flag changes more than the field that was touched.
      setRows((prev) =>
        prev.map((r) =>
          r.id === noticeId
            ? {
                ...r,
                status: patch.status ?? r.status,
                proposal_result: patch.proposalResult ?? r.proposal_result,
                memo: patch.memo ?? r.memo,
                override_reason: patch.overrideReason ?? r.override_reason,
                needs_review: patch.acknowledge ? false : r.needs_review,
              }
            : r,
        ),
      );
      await fetch("/api/reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ noticeId, ...patch }),
      });
    },
    [],
  );

  /** @param mine re-screen what is already collected, without touching the feed */
  async function refresh(mine = false) {
    setBusy({
      tone: "info",
      text: mine
        ? `Screening against ${tenant.name}'s rubric…`
        : "Collecting from the tender feed and screening…",
    });
    try {
      const res = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mine ? { mine: true } : {}),
      });
      const json = await res
        .json()
        .catch(() => ({
          error: `Could not read the response (${res.status})`,
        }));
      if (json.error) {
        setBusy({ tone: "error", text: `Failed — ${json.error}` });
        return;
      }
      setRemaining(json.hasMore ? Math.max(1, remaining - json.fetched) : 0);
      setBusy({
        tone: "ok",
        // The run does a batch at a time. Saying what is left matters — "done"
        // alone reads as "everything is in".
        text: mine
          ? `Screened ${json.evaluated} tenders against ${tenant.name}'s rubric.`
          : `Collected ${json.fetched}, read ${json.attached} documents, screened ${json.evaluated}.` +
            (json.hasMore
              ? " More in the feed — run it again to continue."
              : " The feed is empty."),
      });
      await reload();
    } catch (e) {
      setBusy({ tone: "error", text: `Failed — ${(e as Error).message}` });
    }
  }

  async function resetDemo() {
    if (
      !confirm(
        "Reset the demo?\n\nDecisions, notes, comments, uploads and hand-off records are discarded, and the tender feed is refilled.",
      )
    ) {
      return;
    }
    setBusy({ tone: "info", text: "Resetting…" });
    await fetch("/api/reset", { method: "POST" });
    window.location.reload();
  }

  const filtersOn =
    Boolean(q) ||
    includeExpired ||
    minGrade > 0 ||
    urgentOnly ||
    needsReviewOnly ||
    Boolean(status) ||
    !onlyRelevant;

  /**
   * Summary tiles select **one** condition and release the others.
   *
   * Stacked conditions reach zero results, and from the screen alone there is
   * no telling which one caused it. A summary number means "show me only that",
   * consistently. Combining conditions is what the filter row is for.
   */
  const showOnly = (next: {
    minGrade?: number;
    urgentOnly?: boolean;
    status?: string;
    needsReviewOnly?: boolean;
  }) => {
    setMinGrade(next.minGrade ?? 0);
    setUrgentOnly(next.urgentOnly ?? false);
    setNeedsReviewOnly(next.needsReviewOnly ?? false);
    setStatus(next.status ?? "");
  };

  const resetFilters = () => {
    setQ("");
    setOnlyRelevant(true);
    setIncludeExpired(false);
    setMinGrade(0);
    setUrgentOnly(false);
    setNeedsReviewOnly(false);
    setStatus("");
  };

  return (
    <div className="min-h-screen">
      {/* ══ Header ═══════════════════════════════════════════ */}
      <header className="sticky top-0 z-30 border-b border-ink-200 bg-surface/85 backdrop-blur-xl">
        <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:flex-nowrap sm:px-6 sm:py-0">
          {/* The logo goes to the tender list from anywhere — same position and
              same behaviour as on every other screen. */}
          <Link
            href="/"
            title="Tender list"
            className="flex shrink-0 items-center gap-2.5 transition hover:opacity-70"
          >
            <Logo />
            <div className="leading-tight">
              <h1 className="tight text-[16px] font-semibold text-ink-900">
                {brand.name}
              </h1>
              <p className="hidden text-[12px] text-ink-500 sm:block">{brand.tagline}</p>
            </div>
          </Link>

          {/* Two screens: our own pipeline, and the portfolio. Switch here
              rather than spreading buttons around, so which one you are on is
              always visible. */}
          {isOperator && (
            <div className="flex rounded-lg bg-ink-100 p-[3px]">
              <span className="rounded-[4px] bg-surface px-3 py-[5px] text-[12px] font-semibold text-ink-900 shadow-[var(--shadow-raise)]">
                {brand.operator}
              </span>
              <Link
                href="/portfolio"
                className="rounded-[4px] px-3 py-[5px] text-[12px] font-semibold text-ink-500 transition hover:text-ink-800"
              >
                Portfolio
              </Link>
            </div>
          )}

          <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-2">
            <Link
              href="/settings"
              title="Edit the intake keywords and the scoring rubric"
              className="text-[12px] font-semibold text-ink-500 transition hover:text-ink-900"
            >
              Settings
            </Link>

            {isOperator && (
              <span className="flex items-center gap-1">
                <button
                  onClick={() => refresh()}
                  disabled={busy?.tone === "info"}
                  className="rounded-lg bg-ink-900 px-3 py-2 text-[12px] font-semibold text-on-solid transition hover:bg-ink-700 disabled:cursor-not-allowed disabled:bg-ink-300"
                >
                  {busy?.tone === "info" ? "Running…" : "Run intake"}
                </button>
                <Help
                  wide
                  text={
                    "Collects new tenders from the feed, reads their attached documents and screens them against this workspace's rubric.\n\n" +
                    "A batch at a time. If it says there is more, run it again.\n\n" +
                    (remaining > 0
                      ? `${remaining} tender${remaining === 1 ? "" : "s"} still in the demo feed.`
                      : "The demo feed is empty. Reset the demo to refill it.") +
                    "\n\nIn this demo the feed is local fixture data — nothing is fetched over the network."
                  }
                />
              </span>
            )}

            {/*
              Portfolio companies are screened on request rather than on a
              schedule, so a workspace that has just changed its rubric needs a
              way to see the effect immediately.
            */}
            {viewingAs && (
              <span className="flex items-center gap-1">
                <button
                  onClick={() => refresh(true)}
                  disabled={busy?.tone === "info"}
                  className="rounded-lg bg-brand-600 px-3 py-2 text-[12px] font-semibold text-on-solid transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-ink-300"
                >
                  {busy?.tone === "info"
                    ? "Screening…"
                    : `Screen for ${tenant.name}`}
                </button>
                <Help
                  wide
                  text={
                    "Re-screens the tenders already collected against this company's rubric.\n\n" +
                    "Portfolio screening does not run automatically — you trigger it when choosing what to pass on."
                  }
                />
              </span>
            )}

            {/* Leave a way back, or you are stuck inside another workspace's view. */}
            {viewingAs && (
              <button
                onClick={() => {
                  document.cookie = "bidsight_view=; path=/; max-age=0";
                  window.location.href = "/portfolio";
                }}
                title="Back to the matching screen"
                className="rounded-lg border border-brand-400 bg-brand-50 px-3 py-2 text-[12px] font-semibold text-brand-700 transition hover:bg-brand-100"
              >
                ← Matching
              </button>
            )}

            <button
              onClick={resetDemo}
              title="Discard everything and rebuild the demo from its fixtures"
              className="rounded-lg border border-ink-200 px-3 py-2 text-[12px] font-semibold text-ink-500 transition hover:border-ink-300 hover:bg-ink-50 hover:text-ink-800"
            >
              Reset demo
            </button>
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="px-6 pb-24 pt-5">
        <SyntheticBanner />
        {/* Always mounted, so a screen reader is already watching when the
            message arrives. Errors interrupt; progress and results wait. */}
        <div role="status" aria-live="polite">
          {busy && busy.tone !== "error" && (
            <Toast tone={busy.tone} text={busy.text} onClose={() => setBusy(null)} />
          )}
        </div>
        <div role="alert">
          {busy && busy.tone === "error" && (
            <Toast tone="error" text={busy.text} onClose={() => setBusy(null)} />
          )}
        </div>

        {viewingAs && (
          <div className="mb-4 rounded-[12px] border border-brand-300 bg-brand-50 px-4 py-2.5 text-[13px] font-semibold text-brand-800">
            Viewing the list through {tenant.name}&rsquo;s rubric.
          </div>
        )}

        {/* ══ The one chart ══════════════════════════════════ */}
        {/* Score against closing date. The list cannot show this, and it is the
            question the product exists to answer. */}
        <DeadlineRail rows={rows} />

        {/* ══ Counts, which are also the filters ═════════════ */}
        {/*
          These were five equal stat cards, which is the template shape and
          also a lie about what they are — they are filters that happen to
          carry a count. They now read as one strip of controls: label, figure,
          and the condition each one applies.
        */}
        <section className="mb-4 flex flex-wrap items-stretch overflow-hidden rounded-[12px] border border-ink-200 bg-surface">
          <Stat
            label="All"
            value={stats.total}
            hint="collected and screened"
            onClick={resetFilters}
            active={!filtersOn}
            showActiveMark={false}
          />
          <Stat
            label="Recommended"
            value={stats.recommended}
            hint="70% of the maximum or better"
            onClick={() => showOnly({ minGrade: minGrade === 0.7 ? 0 : 0.7 })}
            active={minGrade === 0.7}
          />
          <Stat
            label="Closing soon"
            value={stats.urgent}
            hint="within seven days"
            onClick={() => showOnly({ urgentOnly: !urgentOnly })}
            active={urgentOnly}
          />
          <Stat
            label="Needs review"
            value={stats.flagged}
            hint="screener wants a person"
            onClick={() => showOnly({ needsReviewOnly: !needsReviewOnly })}
            active={needsReviewOnly}
          />
          <Stat
            label="Going ahead"
            value={stats.going}
            hint={
              stats.budgetSum > 0
                ? `${fmtMoney(stats.budgetSum)} in total`
                : "marked as go"
            }
            onClick={() => showOnly({ status: status === "go" ? "" : "go" })}
            active={status === "go"}
          />
        </section>

        {/* ══ Filters ════════════════════════════════════════ */}
        <section className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-2 rounded-[12px] border border-ink-200 bg-surface px-3 py-2">
          <div className="relative">
            <svg
              className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-500"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fillRule="evenodd"
                d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.817-4.817A6 6 0 012 8z"
                clipRule="evenodd"
              />
            </svg>
            <input
              ref={searchRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Tender or buying authority"
              aria-label="Search tenders"
              className="h-8 w-56 rounded-lg border border-ink-200 pl-8 pr-9 text-[12px] transition placeholder:text-ink-500 hover:border-ink-300 focus:border-brand-500"
            />
            {!q && (
              <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-ink-200 bg-ink-50 px-1 py-px font-medium text-ink-500 micro">
                /
              </kbd>
            )}
          </div>
          <Divider />

          {/* A name that explains itself needs no question mark. */}
          <Toggle
            checked={onlyRelevant}
            onChange={setOnlyRelevant}
            label="In scope only"
            title="Only tenders the screener judged to be in scope. Switch it off to see the excluded ones and why."
          />
          <Toggle
            checked={includeExpired}
            onChange={setIncludeExpired}
            label="Include closed"
            title="Include tenders whose deadline has passed. Useful when looking back at past cases."
          />

          <Divider />

          {/* Grade chips reuse the labels already shown on the cards. */}
          <span className="text-[12px] font-semibold text-ink-500">Grade</span>
          <div className="flex items-center gap-1">
            {[
              { v: 0, label: "Any" },
              { v: 0.5, label: "Worth reviewing+" },
              { v: 0.7, label: "Recommend+" },
              { v: 0.85, label: "Strong only" },
            ].map((g) => (
              <button
                key={g.v}
                onClick={() => setMinGrade(minGrade === g.v ? 0 : g.v)}
                aria-pressed={minGrade === g.v}
                className={`h-8 rounded-lg px-2.5 text-[12px] font-semibold transition ${
                  minGrade === g.v
                    ? "bg-brand-50 text-brand-700"
                    : "text-ink-500 hover:bg-ink-100"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
          <Divider />

          <Select
            value={status}
            ariaLabel="Filter by decision"
            onChange={setStatus}
            options={[{ value: "", label: "Any decision" }, ...STATUS_OPTIONS]}
            className="w-[132px]"
          />
          <Select
            value={sort}
            ariaLabel="Sort order"
            onChange={(v) => setSort(v as SortKey)}
            options={SORTS}
            className="w-[144px]"
          />

          {filtersOn && (
            <button
              onClick={resetFilters}
              className="text-[12px] font-semibold text-ink-500 underline underline-offset-2 transition hover:text-ink-700"
            >
              Clear
            </button>
          )}

          <span className="ml-auto flex items-center gap-3">
            <span className="text-[12px] font-medium text-ink-500">
              {loading ? "Loading…" : `${sorted.length} shown`}
            </span>
            {/* The export is **this filtered list**, so it belongs next to the
                filters. In the header there is no telling what it contains. */}
            <a
              href={`/api/export?${query}`}
              title="Download exactly the list currently on screen"
              className="text-[12px] font-semibold text-ink-500 underline underline-offset-2 transition hover:text-ink-900"
            >
              Export to Excel
            </a>
            {/* How the list is displayed is about the list, so it sits above it
                rather than among the settings-type buttons in the header. */}
            <SegmentedControl
              value={view}
              onChange={setView}
              options={[
                { value: "card", label: "Cards" },
                { value: "table", label: "Table" },
              ]}
            />
          </span>
        </section>

        {/* ══ List ═══════════════════════════════════════════ */}
        {loading && rows.length === 0 ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : sorted.length === 0 ? (
          <EmptyState
            viewingAs={viewingAs}
            tenantName={tenant.name}
            onReset={resetFilters}
            active={[
              ...(q ? [{ label: `Search "${q}"`, clear: () => setQ("") }] : []),
              ...(minGrade > 0
                ? [
                    {
                      label:
                        minGrade === 0.85
                          ? "Strong recommend only"
                          : minGrade === 0.7
                            ? "Recommend and above"
                            : "Worth reviewing and above",
                      clear: () => setMinGrade(0),
                    },
                  ]
                : []),
              ...(urgentOnly
                ? [
                    {
                      label: "Closing within a week",
                      clear: () => setUrgentOnly(false),
                    },
                  ]
                : []),
              ...(needsReviewOnly
                ? [
                    {
                      label: "Needs review",
                      clear: () => setNeedsReviewOnly(false),
                    },
                  ]
                : []),
              ...(status
                ? [
                    {
                      label: `Decision: ${STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status}`,
                      clear: () => setStatus(""),
                    },
                  ]
                : []),
              ...(onlyRelevant
                ? []
                : [
                    {
                      label: "Including out-of-scope",
                      clear: () => setOnlyRelevant(true),
                    },
                  ]),
              ...(includeExpired
                ? [
                    {
                      label: "Including closed tenders",
                      clear: () => setIncludeExpired(false),
                    },
                  ]
                : []),
            ]}
          />
        ) : view === "card" ? (
          <div className="space-y-6">
            {groups.map((g) => (
              <section key={g.label ?? "all"}>
                {g.label && (
                  <GroupHeader label={g.label} count={g.rows.length} />
                )}
                {/* One surface, hairlines between rows. A border and a gap
                    around every tender drew eleven boxes to say "here is a
                    list", and the gaps added more height than the content. */}
                <div className="divide-y divide-ink-200 overflow-hidden rounded-[12px] border border-ink-200 bg-surface">
                  {g.rows.map((r, i) => (
                    <NoticeCard
                      key={r.id}
                      row={r}
                      index={i}
                      onPatch={patchReview}
                      siblings={(titleCounts.get(r.title) ?? 1) - 1}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <TableView rows={sorted} onPatch={patchReview} dashboardSort={sort} />
        )}
      </main>
    </div>
  );
}

/* ══ Parts ══════════════════════════════════════════════════ */

function Logo() {
  // A single point inside a crosshair — picking one out.
  return (
    <div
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
    </div>
  );
}

function GroupHeader({ label, count }: { label: string; count: number }) {
  const tone =
    label === "Strong recommend"
      ? scoreTone(5)
      : label === "Recommend"
        ? scoreTone(4)
        : label === "Worth reviewing"
          ? scoreTone(3)
          : label === "Not recommended"
            ? scoreTone(1)
            : scoreTone(null);
  return (
    <div className="mb-2.5 flex items-center gap-2.5">
      <span
        className="h-2 w-2 rounded-full"
        style={{ background: tone.solid }}
      />
      <h2 className="text-[13px] font-medium text-ink-800">{label}</h2>
      <span className="tnum rounded-md bg-ink-100 px-1.5 py-0.5 text-[12px] font-medium text-ink-500">
        {count}
      </span>
      <span className="h-px flex-1 bg-ink-200" />
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  onClick,
  active = false,
  showActiveMark = true,
}: {
  label: string;
  value: number;
  hint?: string;
  /**
   * Clicking shows only what the number counts.
   *
   * Seeing "Closing soon 8" makes people click it. Previously nothing
   * happened, and matching that view meant setting the filters by hand.
   */
  onClick?: () => void;
  /** Whether this condition is currently on — you have to be able to switch it off. */
  active?: boolean;
  /** "All" is the default state rather than a condition, so it gets no marker. */
  showActiveMark?: boolean;
}) {
  const clickable = Boolean(onClick);
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!clickable}
      aria-pressed={clickable ? active : undefined}
      // A selected filter is a surface step with a hairline above it, not a
      // ring drawn around a card. Figures are ink; the deadline rail is where
      // colour lives now.
      data-inset-focus
      data-no-press
      className={`relative flex min-w-[168px] flex-1 flex-col gap-1 border-r border-ink-200 px-4 py-3 text-left transition-colors last:border-r-0 ${
        clickable ? "cursor-pointer hover:bg-ink-50" : "cursor-default"
      } ${active ? "bg-ink-50" : "bg-surface"}`}
    >
      {active && (
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-0.5 bg-brand-600"
        />
      )}
      <span className="flex items-baseline gap-2">
        <span className="figure text-[20px] leading-none text-ink-900">
          {value}
        </span>
        <span className="text-[13px] text-ink-700">{label}</span>
        {active && showActiveMark && (
          <span className="text-[12px] text-brand-700">showing</span>
        )}
      </span>
      <span className="text-[12px] leading-tight text-ink-500">
        {hint ?? ""}
      </span>
    </button>
  );
}

function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; hint?: string }[];
}) {
  return (
    <div className="flex rounded-lg border border-ink-200 bg-ink-100 p-[3px]">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          title={o.hint}
          className={`rounded-[4px] px-2.5 py-1 text-[12px] font-semibold transition ${
            value === o.value
              ? "bg-surface text-ink-900 shadow-[var(--shadow-raise)]"
              : "text-ink-500 hover:text-ink-700"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Divider() {
  return <span className="h-5 w-px bg-ink-200" />;
}

function Toggle({
  checked,
  onChange,
  label,
  title,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  /** The name carries it; one extra layer goes in the tooltip. */
  title?: string;
}) {
  return (
    <button
      onClick={() => onChange(!checked)}
      aria-pressed={checked}
      title={title}
      className={`flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12px] font-semibold transition ${
        checked ? "bg-brand-50 text-brand-700" : "text-ink-500 hover:bg-ink-100"
      }`}
    >
      <span
        className={`grid h-3.5 w-3.5 place-items-center rounded-[4px] border transition ${
          checked
            ? "border-brand-600 bg-brand-600"
            : "border-ink-300 bg-surface"
        }`}
      >
        {checked && (
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
            <path
              d="M2.5 6.5l2.5 2.5 4.5-5"
              stroke="var(--color-on-solid)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
      {label}
    </button>
  );
}

/**
 * Progress and result.
 *
 * These used to disappear after five seconds. The work takes minutes, so anyone
 * who scrolled away or switched tabs **never saw the result.** Finished states
 * now stay until dismissed; only the in-progress one clears itself, because the
 * next state replaces it.
 */
function Toast({
  tone,
  text,
  onClose,
}: {
  tone: "info" | "error" | "ok";
  text: string;
  onClose?: () => void;
}) {
  const style =
    tone === "error"
      ? {
          // The only red in the interface. The score ramp used to end in rose,
          // which left a genuine failure with no colour of its own.
          borderColor: "var(--color-danger)",
          background: "var(--color-danger-tint)",
          color: "var(--color-danger-text)",
        }
      : tone === "ok"
        ? {
            borderColor: "var(--color-s5)",
            background: "var(--color-s5-tint)",
            color: "var(--color-s5-text)",
          }
        : {
            borderColor: "var(--color-brand-200)",
            background: "var(--color-brand-50)",
            color: "var(--color-brand-700)",
          };
  return (
    <div
      className="animate-reveal mb-4 flex items-start gap-2.5 rounded-[12px] border px-4 py-2.5 text-[13px] font-semibold"
      style={style}
    >
      {tone === "info" && (
        <span className="mt-[3px] h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
      )}
      <span className="prose-body flex-1">{text}</span>
      {tone !== "info" && onClose && (
        <button
          onClick={onClose}
          aria-label="Dismiss"
          className="shrink-0 rounded px-1.5 text-[14px] leading-none opacity-60 transition hover:opacity-100"
        >
          ×
        </button>
      )}
    </div>
  );
}

function CardSkeleton() {
  return (
    <div className="rounded-[12px] border border-ink-200 bg-surface p-4">
      <div className="flex gap-5">
        <div className="skeleton h-[54px] w-[54px] shrink-0 rounded-full" />
        <div className="flex-1 space-y-2.5">
          <div className="skeleton h-3 w-40 rounded" />
          <div className="skeleton h-4 w-2/3 rounded" />
          <div className="skeleton h-3 w-1/3 rounded" />
          <div className="skeleton h-4 w-52 rounded" />
        </div>
        <div className="hidden w-[176px] shrink-0 space-y-2 lg:block">
          <div className="skeleton h-8 rounded-lg" />
          <div className="skeleton h-8 rounded-lg" />
        </div>
      </div>
    </div>
  );
}

/** Said once, at the top, and not repeated on every row. */
function SyntheticBanner() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-4 rounded-[12px] border border-ink-200 bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="rounded-md bg-ink-900 px-1.5 py-0.5 text-[12px] font-medium leading-none text-on-solid">
          Demo
        </span>
        <p className="text-[13px] text-ink-700">{SYNTHETIC_NOTICE}</p>
        <button
          onClick={() => setOpen(!open)}
          className="ml-auto text-[12px] font-medium text-brand-700 hover:underline"
        >
          {open ? "Hide" : "What is real here?"}
        </button>
      </div>
      {open && (
        <ul className="animate-reveal mt-2.5 space-y-1.5 border-t border-ink-200 pt-2.5 text-[13px] leading-relaxed text-ink-600">
          <li>
            <b>Real:</b> the screening rules, the scoring maths, the document
            extractors, the filters, the export. Attachments are generated
            locally and put through the same parsers the original used.
          </li>
          <li>
            <b>Fictional:</b> every agency, tender, budget, document, person and
            outcome.
          </li>
          <li>
            <b>Simulated:</b> the tender feed, the hand-off to a portfolio
            company, and the extraction of the one legacy binary attachment that
            cannot be generated here. Each is labelled where it appears.
          </li>
          <li>
            <b>Absent:</b> authentication, databases, hosted models, scheduled
            jobs and outbound network calls of any kind.
          </li>
        </ul>
      )}
    </div>
  );
}

/**
 * Nothing to show.
 *
 * This used to be one line: "no tenders match". But half a dozen conditions can
 * be active at once, and there was **no way to tell which one emptied it.** Now
 * the active conditions are listed and can be released one at a time.
 */
function EmptyState({
  viewingAs,
  tenantName,
  onReset,
  active,
}: {
  viewingAs: boolean;
  tenantName: string;
  onReset: () => void;
  active: { label: string; clear: () => void }[];
}) {
  return (
    <div className="rounded-[12px] border border-dashed border-ink-300 bg-surface px-6 py-16 text-center">
      <div className="mx-auto mb-3.5 grid h-12 w-12 place-items-center rounded-[12px] bg-ink-100">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          className="text-ink-500"
        >
          <circle
            cx="12"
            cy="12"
            r="8.5"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <circle
            cx="12"
            cy="12"
            r="3"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>
      </div>

      {active.length > 0 ? (
        <>
          <p className="text-[14px] font-medium text-ink-800">
            Nothing matches the current filters
          </p>
          <p className="mt-1 text-[13px] text-ink-500">
            Release them one at a time below.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-1.5">
            {active.map((f) => (
              <button
                key={f.label}
                onClick={f.clear}
                className="flex items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50 px-2.5 py-1.5 text-[12px] font-semibold text-ink-600 transition hover:border-ink-300 hover:bg-surface"
              >
                {f.label}
                <span className="text-ink-500">×</span>
              </button>
            ))}
          </div>
          <button
            onClick={onReset}
            className="mt-3.5 text-[13px] font-semibold text-brand-700 hover:underline"
          >
            Clear all filters
          </button>
        </>
      ) : (
        <>
          <p className="text-[14px] font-medium text-ink-800">
            Nothing screened yet
          </p>
          {/* The instruction has to match the situation — from another
              workspace's view, "Run intake" is the wrong button. */}
          <p className="mt-1 text-[13px] leading-relaxed text-ink-500">
            {viewingAs ? (
              <>
                This workspace is screened <b>on request</b>. Use{" "}
                <b>Screen for {tenantName}</b> above.
              </>
            ) : (
              <>
                Use <b>Run intake</b> above to collect from the tender feed.
              </>
            )}
          </p>
        </>
      )}
    </div>
  );
}
