"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DashboardRow } from "@/lib/types";
import {
  AXES,
  Chevron,
  DdayChip,
  RESULT_OPTIONS,
  STATUS_OPTIONS,
  ScorePill,
  Select,
  dday,
  fmtDateFull,
  fmtMoney,
  gradeOf,
  tenderName,
} from "./ui";
import { NoticeDetail, type ReviewPatch } from "./notice-card";
import { useExit } from "./use-exit";

type SortDir = "asc" | "desc";
type SortState = { key: string; dir: SortDir };

/**
 * The comparable value for each column.
 * Not what is displayed — what can be ordered. Contract value has to be a raw
 * number, and the decision has to compare by the select's own order
 * (not reviewed → go → skip) to match what a reader expects.
 */
const SORT_VALUES: Record<string, (r: DashboardRow) => string | number | null> =
  {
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
    ...Object.fromEntries(
      AXES.map((a) => [a.key, (r: DashboardRow) => r[a.key] as number | null]),
    ),
    // The maximum varies per tender (unscored criteria leave the denominator), so
    // compare the ratio rather than the total.
    total: (r) =>
      r.total !== null && r.max_possible ? r.total / r.max_possible : null,
    status: (r) => {
      const i = STATUS_OPTIONS.findIndex(
        (o) => o.value === (r.status ?? "pending"),
      );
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

/**
 * Which columns a reader can put away.
 *
 * Sixteen columns is honest for a spreadsheet view, but it still runs past the
 * right edge at 1440. Rather than guessing which four matter least for
 * everyone, the four that are never optional — the tender, how long is left,
 * the total and the way into the detail — always show, and the rest are the
 * reader's call.
 */
type ColId =
  | "review_due"
  | "closes_at"
  | "institution"
  | "reference"
  | "budget"
  | "criteria"
  | "status"
  | "proposal_result";

const OPTIONAL_COLS: { id: ColId; label: string }[] = [
  { id: "review_due", label: "Review by" },
  { id: "closes_at", label: "Closes" },
  { id: "institution", label: "Buying authority" },
  { id: "reference", label: "Notice reference" },
  { id: "budget", label: "Value" },
  { id: "criteria", label: "Per-criterion scores" },
  { id: "status", label: "Decision" },
  { id: "proposal_result", label: "Outcome" },
];

/**
 * Where the column choice is kept.
 *
 * It is a view preference, like a sort order, not demo data — so it lives in
 * the browser rather than the store, and `Reset demo` leaves it alone.
 */
const COLUMNS_KEY = "bidsight.table.hidden-columns";

/**
 * Storage is writable by hand and outlives any build, so nothing in it is
 * trusted: anything that is not a known column id is dropped. A value written
 * by an older version with different columns degrades to showing them.
 */
function readHidden(): Set<ColId> {
  // TableView only mounts once the reader switches to it, which is after
  // hydration, so reading during the first render is safe. If the table ever
  // becomes the default view this has to move into an effect.
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(COLUMNS_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    const known = new Set<string>(OPTIONAL_COLS.map((c) => c.id));
    return new Set(parsed.filter((v): v is ColId => typeof v === "string" && known.has(v)));
  } catch {
    // Storage disabled, quota full, or the value is not JSON. A preference is
    // not worth failing the table for.
    return new Set();
  }
}

function writeHidden(hidden: Set<ColId>): void {
  try {
    window.localStorage.setItem(COLUMNS_KEY, JSON.stringify([...hidden]));
  } catch {
    // Same: the table still works, the choice just will not survive a reload.
  }
}

/** The group separators, drawn on the first column of each group. */
/**
 * Criterion column width. At 54 the longest labels — Window, On-site,
 * Record, Overall — were cut by a few pixels each, so the header read as a
 * rendering fault rather than a tight fit.
 */
const CRITERION_W = 62;

const EDGE_TH = "border-l border-ink-200";
const EDGE_TD = "border-l border-ink-100";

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
  const pickable =
    sortKey === "budget" || sortKey === "dday" || sortKey === "total";
  const justify =
    align === "right"
      ? "justify-end"
      : align === "center"
        ? "justify-center"
        : "justify-start";

  return (
    <th
      className={`px-3 py-2.5 ${className}`}
      aria-sort={
        active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"
      }
    >
      {pickable ? (
        <span className={`flex items-center gap-1 ${justify}`}>
          <span
            className={`whitespace-nowrap ${active ? "text-ink-900" : "text-ink-500"}`}
          >
            {children}
          </span>
          <span className="flex flex-col leading-none">
            <button
              type="button"
              onClick={() => onSortDir(sortKey, "asc")}
              aria-label={`Sort ${sortKey} ascending`}
              title="Smallest first"
              className={`transition-colors ${
                active && sort.dir === "asc"
                  ? "text-brand-600"
                  : "text-ink-400 hover:text-ink-600"
              }`}
            >
              <Chevron up className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onSortDir(sortKey, "desc")}
              aria-label={`Sort ${sortKey} descending`}
              title="Largest first"
              className={`transition-colors ${
                active && sort.dir === "desc"
                  ? "text-brand-600"
                  : "text-ink-400 hover:text-ink-600"
              }`}
            >
              <Chevron className="h-3 w-3" />
            </button>
          </span>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => onSort(sortKey)}
          title={`Sort ${active ? (sort.dir === "asc" ? "descending" : "ascending") : ""}`}
          className={`group flex w-full items-center gap-1 ${justify} transition-colors ${
            active ? "text-ink-900" : "text-ink-500 hover:text-ink-700"
          }`}
        >
          <span className="whitespace-nowrap">{children}</span>
          {/* Only the active column shows its direction solidly; the rest hint on hover. */}
          <span
            aria-hidden
            className={`leading-none ${
              active
                ? "text-brand-600"
                : "text-ink-400 opacity-0 group-hover:opacity-100"
            }`}
          >
            <Chevron
              up={active && sort.dir === "asc"}
              className="h-3.5 w-3.5"
            />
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

  const sorted = useMemo(
    () => [...rows].sort((a, b) => compare(a, b, sort)),
    [rows, sort],
  );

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

  const [hidden, setHidden] = useState<Set<ColId>>(readHidden);
  const show = (id: ColId) => !hidden.has(id);
  // Written here rather than in an effect on `hidden`: an effect would fire on
  // mount and overwrite the stored choice with the default before anyone had
  // changed anything.
  const commit = (next: Set<ColId>) => {
    writeHidden(next);
    setHidden(next);
  };
  const toggle = (id: ColId) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    commit(next);
  };

  // Group widths are counted, not written down, so hiding a column cannot leave
  // a header spanning a column that is no longer there.
  const g1 =
    2 +
    [
      show("review_due"),
      show("closes_at"),
      show("institution"),
      show("reference"),
      show("budget"),
    ].filter(Boolean).length;
  const g2 = (show("criteria") ? AXES.length : 0) + 1;
  const g3 =
    1 + [show("status"), show("proposal_result")].filter(Boolean).length;
  const colCount = g1 + g2 + g3;

  // Each group's separator sits on whichever of its columns comes first.
  const edge2Criteria = show("criteria");
  const edge3Status = show("status");
  const edge3Result = !show("status") && show("proposal_result");
  const edge3Detail = !show("status") && !show("proposal_result");

  // Narrower than the full set, so the table only scrolls when it has to.
  const minWidth =
    96 * (show("review_due") ? 1 : 0) +
    96 * (show("closes_at") ? 1 : 0) +
    56 +
    150 * (show("institution") ? 1 : 0) +
    300 +
    128 * (show("reference") ? 1 : 0) +
    92 * (show("budget") ? 1 : 0) +
    (show("criteria") ? CRITERION_W * AXES.length : 0) +
    84 +
    120 * (show("status") ? 1 : 0) +
    164 * (show("proposal_result") ? 1 : 0) +
    76;

  return (
    <div>
      <div className="mb-2 flex justify-end">
        <ColumnPicker
          hidden={hidden}
          onToggle={toggle}
          onReset={() => commit(new Set())}
        />
      </div>
      <div
        ref={scrollRef}
        className="thin-scroll overflow-x-auto panel"
      >
        {/*
        Fixed layout. With `auto`, the browser gave the long prose columns the
        room and squeezed the tender title to six wrapped lines with 230px
        rows. The title now has a floor and the criteria columns are as narrow
        as a two-digit figure needs.
      */}
        <table
          className="w-full table-fixed border-collapse text-[13px]"
          style={{ minWidth }}
        >
          <colgroup>
            {show("review_due") && <col style={{ width: 96 }} />}
            {show("closes_at") && <col style={{ width: 96 }} />}
            <col style={{ width: 56 }} />
            {show("institution") && <col style={{ width: 150 }} />}
            <col style={{ width: 300 }} />
            {show("reference") && <col style={{ width: 128 }} />}
            {show("budget") && <col style={{ width: 92 }} />}
            {show("criteria") &&
              AXES.map((a) => <col key={a.key} style={{ width: CRITERION_W }} />)}
            <col style={{ width: 84 }} />
            {show("status") && <col style={{ width: 120 }} />}
            {show("proposal_result") && <col style={{ width: 164 }} />}
            <col style={{ width: 76 }} />
          </colgroup>
          <thead>
            <tr className="border-b border-ink-200 bg-ink-50 text-[12px] text-ink-500">
              <th colSpan={g1} className="whitespace-nowrap px-3 py-2 text-left">
                Tender details
              </th>
              <th colSpan={g2} className={`${EDGE_TH} whitespace-nowrap px-3 py-2 text-center`}>
                {show("criteria") ? "Screening — 30 points" : "Screening"}
              </th>
              <th colSpan={g3} className={`${EDGE_TH} whitespace-nowrap px-3 py-2 text-left`}>
                Review
              </th>
            </tr>
            <tr className="border-b border-ink-200 text-[12px]">
              {show("review_due") && (
                <Th
                  sortKey="review_due"
                  sort={sort}
                  onSort={onSort}
                  onSortDir={onSortDir}
                >
                  Review by
                </Th>
              )}
              {show("closes_at") && (
                <Th
                  sortKey="closes_at"
                  sort={sort}
                  onSort={onSort}
                  onSortDir={onSortDir}
                >
                  Closes
                </Th>
              )}
              <Th
                sortKey="dday"
                sort={sort}
                onSort={onSort}
                onSortDir={onSortDir}
                className="!px-2"
              >
                Days
              </Th>
              {show("institution") && (
                <Th
                  sortKey="institution"
                  sort={sort}
                  onSort={onSort}
                  onSortDir={onSortDir}
                >
                  Buying authority
                </Th>
              )}
              <Th
                sortKey="title"
                sort={sort}
                onSort={onSort}
                onSortDir={onSortDir}
              >
                Tender
              </Th>
              {show("reference") && (
                // Not sortable: a reference has no order anyone wants, and a
                // header that sorted by title instead would be a lie about
                // what clicking it does.
                <th className="px-3 py-2.5 text-ink-500" aria-sort="none">
                  <span className="whitespace-nowrap">Reference</span>
                </th>
              )}
              {show("budget") && (
                <Th
                  sortKey="budget"
                  sort={sort}
                  onSort={onSort}
                  onSortDir={onSortDir}
                  align="right"
                >
                  Value
                </Th>
              )}
              {show("criteria") &&
                AXES.map((a, i) => (
                  <Th
                    key={a.key}
                    sortKey={a.key}
                    sort={sort}
                    onSort={onSort}
                    onSortDir={onSortDir}
                    align="center"
                    className={`!px-1.5 ${i === 0 ? EDGE_TH : ""}`}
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
                className={edge2Criteria ? "" : EDGE_TH}
              >
                Total
              </Th>
              {show("status") && (
                <Th
                  sortKey="status"
                  sort={sort}
                  onSort={onSort}
                  onSortDir={onSortDir}
                  className={edge3Status ? EDGE_TH : ""}
                >
                  Decision
                </Th>
              )}
              {show("proposal_result") && (
                <Th
                  sortKey="proposal_result"
                  sort={sort}
                  onSort={onSort}
                  onSortDir={onSortDir}
                  className={edge3Result ? EDGE_TH : ""}
                >
                  Outcome
                </Th>
              )}
              <th
                className={`px-3 py-2.5 text-center text-ink-500 ${
                  edge3Detail ? EDGE_TH : ""
                }`}
              >
                Detail
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const grade = gradeOf(r.total, r.max_possible);
              const open = openId === r.id;
              return [
                <tr
                  key={r.id}
                  className={`border-b border-ink-100 transition-colors hover:bg-ink-50 ${
                    r.status === "skip" ? "opacity-50" : ""
                  } ${open ? "bg-ink-50" : ""}`}
                >
                  {show("review_due") && (
                    <td className="whitespace-nowrap px-3 py-2.5 text-ink-500">
                      {fmtDateFull(r.review_due)}
                    </td>
                  )}
                  {show("closes_at") && (
                    <td className="whitespace-nowrap px-3 py-2.5 text-ink-700">
                      {fmtDateFull(r.closes_at)}
                    </td>
                  )}
                  <td className="whitespace-nowrap px-2 py-2.5">
                    <DdayChip iso={r.closes_at} />
                  </td>
                  {show("institution") && (
                    <td className="truncate px-3 py-2.5 align-top text-ink-600">
                      {r.notice_institution || r.demand_institution || "—"}
                    </td>
                  )}
                  <td className="px-3 py-2.5 align-top">
                    <a
                      href={r.detail_url ?? "#"}
                      target="_blank"
                      rel="noreferrer"
                      className="line-clamp-2 text-ink-900 decoration-ink-300 underline-offset-[3px] hover:underline"
                      title={tenderName(r.title)}
                    >
                      {tenderName(r.title)}
                    </a>
                    {r.needs_review && (
                      <span
                        className="ml-1.5 rounded px-1 py-0.5 text-[12px]"
                        style={{
                          background: "var(--color-s3-tint)",
                          color: "var(--color-s3-text)",
                        }}
                      >
                        review
                      </span>
                    )}
                    {r.summary && (
                      <div
                        className="mt-0.5 line-clamp-1 text-[12px] text-ink-500"
                        title={r.summary}
                      >
                        {r.summary}
                      </div>
                    )}
                  </td>
                  {show("reference") && (
                    <td className="tnum whitespace-nowrap px-3 py-2.5 align-top text-ink-500">
                      {r.id}
                    </td>
                  )}
                  {show("budget") && (
                    <td className="tnum whitespace-nowrap px-3 py-2.5 text-right align-top text-ink-800">
                      {fmtMoney(
                        r.budget_estimate ??
                          r.budget_amount ??
                          r.estimated_price,
                      )}
                    </td>
                  )}
                  {show("criteria") &&
                    AXES.map((a, i) => (
                      <td
                        key={a.key}
                        className={`px-1.5 py-2.5 text-center ${i === 0 ? EDGE_TD : ""}`}
                      >
                        <ScorePill value={r[a.key] as number | null} />
                      </td>
                    ))}
                  <td
                    className={`px-3 py-2.5 text-center ${edge2Criteria ? "" : EDGE_TD}`}
                  >
                    {r.total === null ? (
                      <span className="text-[12px] text-ink-500">—</span>
                    ) : (
                      <span className="tnum inline-flex items-baseline gap-px">
                        <b
                          className="figure text-[14px]"
                          style={{ color: grade.tone.text }}
                        >
                          {r.total}
                        </b>
                        <span className="text-[12px] text-ink-500">
                          /{r.max_possible}
                        </span>
                      </span>
                    )}
                  </td>
                  {show("status") && (
                    <td className={`px-3 py-2.5 ${edge3Status ? EDGE_TD : ""}`}>
                      <Select
                        value={r.status ?? "pending"}
                        ariaLabel="Decision"
                        onChange={(v) => onPatch(r.id, { status: v })}
                        options={STATUS_OPTIONS}
                        accent={r.status === "go"}
                        className="w-[112px]"
                      />
                    </td>
                  )}
                  {show("proposal_result") && (
                    <td className={`px-3 py-2.5 ${edge3Result ? EDGE_TD : ""}`}>
                      <Select
                        value={r.proposal_result ?? ""}
                        ariaLabel="Outcome"
                        onChange={(v) => onPatch(r.id, { proposalResult: v })}
                        options={RESULT_OPTIONS.map((o) => ({
                          value: o,
                          label: o || "—",
                        }))}
                        className="w-[140px]"
                      />
                    </td>
                  )}
                  <td
                    className={`px-3 py-2.5 text-center ${edge3Detail ? EDGE_TD : ""}`}
                  >
                    {/* One at a time — several open rows and you lose your place. */}
                    <button
                      type="button"
                      onClick={() => setOpenId(open ? null : r.id)}
                      aria-expanded={open}
                      className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12px] transition-colors ${
                        open
                          ? "bg-ink-900 text-on-solid hover:bg-ink-700"
                          : "border border-ink-200 text-ink-600 hover:border-ink-300 hover:bg-ink-100 hover:text-ink-900"
                      }`}
                    >
                      {open ? "Hide" : "Show"}
                    </button>
                  </td>
                </tr>,
                open && (
                  <tr
                    key={`${r.id}-detail`}
                    className="border-b border-ink-200"
                  >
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
    </div>
  );
}

/**
 * Which columns to keep.
 *
 * Sixteen columns scroll past the right edge at 1440, and which four matter
 * least depends on what you are doing — chasing deadlines, comparing scores,
 * reporting on outcomes. So it is a choice rather than a guess. The four that
 * are never optional are not listed, because offering to hide the tender title
 * is not a real choice.
 */
function ColumnPicker({
  hidden,
  onToggle,
  onReset,
}: {
  hidden: Set<ColId>;
  onToggle: (id: ColId) => void;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  // 100ms is the `depart` duration `.animate-emerge` uses on the way out.
  const menu = useExit(open, 100);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node))
        setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded-lg border border-ink-200 bg-surface px-3 py-1.5 text-[12px] text-ink-600 transition-colors hover:border-ink-300 hover:text-ink-900"
      >
        Columns
        {/* Counts what the control acts on. It cannot say "13 shown", because
            one of these entries — the per-criterion scores — is six columns,
            so any column count here would disagree with the list below it. */}
        {hidden.size > 0 && <span className="tnum text-ink-500">{hidden.size} hidden</span>}
        <Chevron up={open} className="h-4 w-4 text-ink-500" />
      </button>

      {menu.render && (
        <div
          data-state={menu.state}
          className="animate-emerge absolute right-0 z-30 mt-1 w-60 origin-top-right panel p-2 shadow-[var(--shadow-pop)]"
        >
          {OPTIONAL_COLS.map((c) => (
            <label
              key={c.id}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] text-ink-700 transition-colors hover:bg-ink-50"
            >
              <input
                type="checkbox"
                checked={!hidden.has(c.id)}
                onChange={() => onToggle(c.id)}
                className="h-4 w-4 accent-brand-600"
              />
              {c.label}
            </label>
          ))}
          <div className="mt-1 border-t border-ink-100 pt-1">
            <button
              type="button"
              onClick={onReset}
              disabled={hidden.size === 0}
              className="w-full rounded-lg px-2 py-1.5 text-left text-[13px] text-ink-500 transition-colors hover:bg-ink-50 hover:text-ink-900 disabled:cursor-not-allowed disabled:text-ink-300 disabled:hover:bg-transparent"
            >
              Show all
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
