"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DashboardRow } from "@/lib/types";
import {
  AXES,
  Badge,
  DdayChip,
  RESULT_OPTIONS,
  STATUS_OPTIONS,
  ScorePill,
  Select,
  dday,
  fmtDateFull,
  fmtMoney,
  gradeOf,
} from "./ui";
import { NoticeDetail, type ReviewPatch } from "./notice-card";

type SortDir = "asc" | "desc";
type SortState = { key: string; dir: SortDir };

/**
 * The comparable value for each column.
 * Not what is displayed — what can be ordered. Contract value has to be a raw
 * number, and the decision has to compare by the select's own order
 * (not reviewed → go → skip) to match what a reader expects.
 */
const SORT_VALUES: Record<string, (r: DashboardRow) => string | number | null> = {
  review_due: (r) => r.review_due,
  closes_at: (r) => r.closes_at,
  dday: (r) => dday(r.closes_at),
  org_type: (r) => r.review_org_type ?? r.org_type,
  institution: (r) => r.notice_institution || r.demand_institution || null,
  title: (r) => r.title,
  budget: (r) => r.budget_estimate ?? r.budget_amount ?? r.estimated_price,
  project_period: (r) => r.project_period,
  kpi_issue: (r) => r.kpi_issue,
  notes: (r) => r.notes,
  ...Object.fromEntries(AXES.map((a) => [a.key, (r: DashboardRow) => r[a.key] as number | null])),
  // The maximum varies per tender (unscored criteria leave the denominator), so
  // compare the ratio rather than the total.
  total: (r) => (r.total !== null && r.max_possible ? r.total / r.max_possible : null),
  status: (r) => {
    const i = STATUS_OPTIONS.findIndex((o) => o.value === (r.status ?? "pending"));
    return i < 0 ? STATUS_OPTIONS.length : i;
  },
  proposal_result: (r) => r.proposal_result || null,
};

/** Direction on first click — scores and money read best largest-first. */
const FIRST_DIR: Record<string, SortDir> = {
  total: "desc",
  budget: "desc",
  ...Object.fromEntries(AXES.map((a) => [a.key, "desc" as SortDir])),
};

/** Keep the table in step with the sort chosen above it. */
const FROM_DASHBOARD: Record<string, SortState> = {
  score: { key: "total", dir: "desc" },
  deadline: { key: "dday", dir: "asc" },
  budget: { key: "budget", dir: "desc" },
};

function compare(a: DashboardRow, b: DashboardRow, { key, dir }: SortState) {
  const get = SORT_VALUES[key];
  if (!get) return 0;
  const va = get(a);
  const vb = get(b);

  // Blanks always sink, whichever direction — the same as a spreadsheet.
  const ea = va === null || va === undefined || va === "";
  const eb = vb === null || vb === undefined || vb === "";
  if (ea && eb) return 0;
  if (ea) return 1;
  if (eb) return -1;

  const sign = dir === "asc" ? 1 : -1;

  // Compare numerically whenever both sides read as numbers.
  //
  // A value arriving as a string sorts lexically, which put "8407" above
  // "250000000" — so $84K outranked $2.5M. That happened. The guard stays here
  // as well as at the source, because a sort that is quietly wrong is a sort
  // nobody notices.
  const na = typeof va === "number" ? va : Number(va);
  const nb = typeof vb === "number" ? vb : Number(vb);
  if (
    Number.isFinite(na) &&
    Number.isFinite(nb) &&
    String(va).trim() !== "" &&
    String(vb).trim() !== ""
  ) {
    return (na - nb) * sign;
  }
  return String(va).localeCompare(String(vb), "en") * sign;
}

/** A sortable header cell. */
function Th({
  sortKey,
  sort,
  onSort,
  onSortDir,
  align = "left",
  className = "",
  children,
}: {
  sortKey: string;
  sort: SortState;
  onSort: (key: string) => void;
  /** Set the direction outright — for columns with their own arrows. */
  onSortDir: (key: string, dir: SortDir) => void;
  align?: "left" | "right" | "center";
  className?: string;
  children: React.ReactNode;
}) {
  const active = sort.key === sortKey;
  /**
   * The three people actually flip back and forth. Only these show both arrows
   * permanently; every other column toggles by clicking its title, which keeps
   * the header from becoming noisy.
   */
  const pickable = sortKey === "budget" || sortKey === "dday" || sortKey === "total";
  const justify =
    align === "right" ? "justify-end" : align === "center" ? "justify-center" : "justify-start";

  return (
    <th
      className={`px-3 py-2.5 font-semibold ${className}`}
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
    >
      {pickable ? (
        <span className={`flex items-center gap-1 ${justify}`}>
          <span className={`whitespace-nowrap ${active ? "text-ink-900" : "text-ink-500"}`}>
            {children}
          </span>
          <span className="flex flex-col leading-none">
            <button
              type="button"
              onClick={() => onSortDir(sortKey, "asc")}
              aria-label={`Sort ${sortKey} ascending`}
              title="Smallest first"
              className={`text-[8px] transition ${
                active && sort.dir === "asc" ? "text-brand-600" : "text-ink-300 hover:text-ink-600"
              }`}
            >
              ▲
            </button>
            <button
              type="button"
              onClick={() => onSortDir(sortKey, "desc")}
              aria-label={`Sort ${sortKey} descending`}
              title="Largest first"
              className={`text-[8px] transition ${
                active && sort.dir === "desc" ? "text-brand-600" : "text-ink-300 hover:text-ink-600"
              }`}
            >
              ▼
            </button>
          </span>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => onSort(sortKey)}
          title={`Sort ${active ? (sort.dir === "asc" ? "descending" : "ascending") : ""}`}
          className={`group flex w-full items-center gap-1 ${justify} transition ${
            active ? "text-ink-900" : "text-ink-500 hover:text-ink-700"
          }`}
        >
          <span className="whitespace-nowrap">{children}</span>
          {/* Only the active column shows its direction solidly; the rest hint on hover. */}
          <span
            aria-hidden
            className={`text-[8px] leading-none ${
              active ? "text-brand-600" : "text-ink-300 opacity-0 group-hover:opacity-100"
            }`}
          >
            {active ? (sort.dir === "asc" ? "▲" : "▼") : "▼"}
          </span>
        </button>
      )}
    </th>
  );
}

/** The spreadsheet view. Column order matches the review sheet. */
export default function TableView({
  rows,
  onPatch,
  dashboardSort = "score",
}: {
  rows: DashboardRow[];
  onPatch: (noticeId: string, patch: ReviewPatch) => void;
  /** The sort chosen above the list — the table follows it. */
  dashboardSort?: string;
}) {
  const [sort, setSort] = useState<SortState>(
    () => FROM_DASHBOARD[dashboardSort] ?? { key: "total", dir: "desc" },
  );
  const [openId, setOpenId] = useState<string | null>(null);

  /**
   * Changing the sort above the list resets a column sort chosen here.
   * Adjusted during render rather than in an effect — an effect would render
   * the old order once before correcting it.
   */
  const [lastDashboardSort, setLastDashboardSort] = useState(dashboardSort);
  if (dashboardSort !== lastDashboardSort) {
    setLastDashboardSort(dashboardSort);
    const next = FROM_DASHBOARD[dashboardSort];
    if (next) setSort(next);
  }

  const sorted = useMemo(() => [...rows].sort((a, b) => compare(a, b, sort)), [rows, sort]);

  /**
   * The table scrolls sideways but the detail row spans it. Left alone, the
   * detail stretches to the full table width and has to be scrolled to read.
   * Measure the visible width and pin the detail inside it, so the detail stays
   * put while the table moves.
   */
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setViewportWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const onSort = (key: string) =>
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : { key, dir: FIRST_DIR[key] ?? "asc" },
    );

  /** An arrow click pins the direction rather than toggling it. */
  const onSortDir = (key: string, dir: SortDir) => setSort({ key, dir });

  // 10 tender columns + the criteria + total, decision, outcome, detail
  const colCount = 10 + AXES.length + 4;

  return (
    <div
      ref={scrollRef}
      className="thin-scroll overflow-x-auto rounded-[14px] border border-ink-200 bg-white"
    >
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="border-b border-ink-200 bg-ink-50 text-[11px] font-bold uppercase tracking-wider text-ink-400">
            <th colSpan={10} className="border-r border-ink-200 px-3 py-2 text-left">
              Tender details
            </th>
            <th colSpan={7} className="border-r border-ink-200 px-3 py-2 text-center">
              Screening — 30 points
            </th>
            <th colSpan={3} className="px-3 py-2 text-left">
              Review
            </th>
          </tr>
          <tr className="border-b border-ink-200 text-[11px] font-semibold">
            <Th sortKey="review_due" sort={sort} onSort={onSort} onSortDir={onSortDir}>
              Review by
            </Th>
            <Th sortKey="closes_at" sort={sort} onSort={onSort} onSortDir={onSortDir}>
              Closes
            </Th>
            <Th sortKey="dday" sort={sort} onSort={onSort} onSortDir={onSortDir} className="!px-2">
              Days
            </Th>
            <Th sortKey="org_type" sort={sort} onSort={onSort} onSortDir={onSortDir} className="!px-2">
              Buyer
            </Th>
            <Th sortKey="institution" sort={sort} onSort={onSort} onSortDir={onSortDir}>
              Buying authority
            </Th>
            <Th sortKey="title" sort={sort} onSort={onSort} onSortDir={onSortDir}>
              Tender
            </Th>
            <Th sortKey="budget" sort={sort} onSort={onSort} onSortDir={onSortDir} align="right">
              Value
            </Th>
            <Th sortKey="project_period" sort={sort} onSort={onSort} onSortDir={onSortDir}>
              Period
            </Th>
            <Th sortKey="kpi_issue" sort={sort} onSort={onSort} onSortDir={onSortDir}>
              KPI
            </Th>
            <Th
              sortKey="notes"
              sort={sort}
              onSort={onSort}
              onSortDir={onSortDir}
              className="border-r border-ink-200"
            >
              Notes
            </Th>
            {AXES.map((a) => (
              <Th
                key={a.key}
                sortKey={a.key}
                sort={sort}
                onSort={onSort}
                onSortDir={onSortDir}
                align="center"
                className="!px-1.5"
              >
                {a.short}
              </Th>
            ))}
            <Th
              sortKey="total"
              sort={sort}
              onSort={onSort}
              onSortDir={onSortDir}
              align="center"
              className="border-r border-ink-200"
            >
              Total
            </Th>
            <Th sortKey="status" sort={sort} onSort={onSort} onSortDir={onSortDir}>
              Decision
            </Th>
            <Th sortKey="proposal_result" sort={sort} onSort={onSort} onSortDir={onSortDir}>
              Outcome
            </Th>
            <th className="px-3 py-2.5 text-center font-semibold text-ink-500">Detail</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const grade = gradeOf(r.total, r.max_possible);
            const open = openId === r.id;
            return [
              <tr
                key={r.id}
                className={`border-b border-ink-100 transition hover:bg-ink-50 ${
                  r.status === "skip" ? "opacity-50" : ""
                } ${open ? "bg-ink-50" : ""}`}
              >
                <td className="whitespace-nowrap px-3 py-2.5 text-ink-500">
                  {fmtDateFull(r.review_due)}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 font-medium text-ink-700">
                  {fmtDateFull(r.closes_at)}
                </td>
                <td className="whitespace-nowrap px-2 py-2.5">
                  <DdayChip iso={r.closes_at} />
                </td>
                <td className="whitespace-nowrap px-2 py-2.5">
                  {(r.review_org_type ?? r.org_type) && (
                    <Badge variant="outline">{r.review_org_type ?? r.org_type}</Badge>
                  )}
                </td>
                <td className="max-w-[180px] truncate px-3 py-2.5 text-ink-600">
                  {r.notice_institution || r.demand_institution || "—"}
                </td>
                <td className="max-w-[400px] px-3 py-2.5">
                  <a
                    href={r.detail_url ?? "#"}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-ink-900 decoration-ink-300 underline-offset-[3px] hover:underline"
                  >
                    {r.title}
                  </a>
                  {r.needs_review && (
                    <span className="ml-1.5 rounded px-1 py-[1px] text-[10.5px] font-bold uppercase" style={{ background: "var(--color-s3-tint)", color: "var(--color-s3-text)" }}>
                      review
                    </span>
                  )}
                  {r.summary && (
                    <div className="mt-0.5 line-clamp-1 text-[12px] text-ink-400">{r.summary}</div>
                  )}
                </td>
                <td className="tnum whitespace-nowrap px-3 py-2.5 text-right font-bold text-ink-800">
                  {fmtMoney(r.budget_estimate ?? r.budget_amount ?? r.estimated_price)}
                </td>
                {/* Truncated cells show the full value on hover. */}
                <td className="max-w-[140px] truncate px-3 py-2.5 text-ink-600" title={r.project_period ?? ""}>
                  {r.project_period || "—"}
                </td>
                <td className="max-w-[180px] truncate px-3 py-2.5 text-ink-600" title={r.kpi_issue ?? ""}>
                  {r.kpi_issue || "—"}
                </td>
                <td
                  className="max-w-[200px] truncate border-r border-ink-100 px-3 py-2.5 text-ink-600"
                  title={r.notes ?? ""}
                >
                  {r.notes || "—"}
                </td>
                {AXES.map((a) => (
                  <td key={a.key} className="px-1.5 py-2.5 text-center">
                    <ScorePill value={r[a.key] as number | null} />
                  </td>
                ))}
                <td className="border-r border-ink-100 px-3 py-2.5 text-center">
                  {r.total === null ? (
                    <span className="text-[12px] text-ink-300">—</span>
                  ) : (
                    <span className="tnum inline-flex items-baseline gap-px">
                      <b className="text-[15px] font-extrabold" style={{ color: grade.tone.text }}>
                        {r.total}
                      </b>
                      <span className="text-[12px] text-ink-400">/{r.max_possible}</span>
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <Select
                    value={r.status ?? "pending"}
                    ariaLabel="Decision"
                    onChange={(v) => onPatch(r.id, { status: v })}
                    options={STATUS_OPTIONS}
                    accent={r.status === "go"}
                    className="w-[112px]"
                  />
                </td>
                <td className="px-3 py-2.5">
                  <Select
                    value={r.proposal_result ?? ""}
                    ariaLabel="Outcome"
                    onChange={(v) => onPatch(r.id, { proposalResult: v })}
                    options={RESULT_OPTIONS.map((o) => ({ value: o, label: o || "—" }))}
                    className="w-[140px]"
                  />
                </td>
                <td className="px-3 py-2.5 text-center">
                  {/* One at a time — several open rows and you lose your place. */}
                  <button
                    type="button"
                    onClick={() => setOpenId(open ? null : r.id)}
                    aria-expanded={open}
                    className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12px] font-semibold transition ${
                      open
                        ? "bg-ink-900 text-white hover:bg-ink-700"
                        : "border border-ink-200 text-ink-600 hover:border-ink-300 hover:bg-ink-100 hover:text-ink-900"
                    }`}
                  >
                    {open ? "Hide" : "Show"}
                  </button>
                </td>
              </tr>,
              open && (
                <tr key={`${r.id}-detail`} className="border-b border-ink-200">
                  <td colSpan={colCount} className="bg-ink-50 p-0">
                    <div
                      className="sticky left-0 px-5 py-5"
                      style={{ width: viewportWidth || undefined }}
                    >
                      <NoticeDetail row={r} onPatch={onPatch} />
                    </div>
                  </td>
                </tr>
              ),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}
