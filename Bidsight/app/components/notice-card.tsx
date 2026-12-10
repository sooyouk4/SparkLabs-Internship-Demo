"use client";

import { useState } from "react";
import type { DashboardRow } from "@/lib/types";
import Comments from "./comments";
import DocumentPanel from "./document-panel";
import AuditTrail from "./audit-trail";
import { useExit } from "./use-exit";
import {
  AXES,
  Badge,
  Chevron,
  Field,
  RESULT_OPTIONS,
  ScorePill,
  ScoreRing,
  Select,
  dday,
  fmtDate,
  fmtDateFull,
  fmtMoney,
  gradeOf,
  tenderName,
} from "./ui";

export type ReviewPatch = {
  status?: string;
  proposalResult?: string;
  memo?: string;
  overrideReason?: string;
  acknowledge?: boolean;
};

/* ── Reading the rationale ─────────────────────────────────
   Each criterion's rationale is one sentence that mixes the screener's own
   words with a line quoted from the tender documents. The quote is the
   evidence a reviewer has to agree or disagree with, so it is pulled out and
   set as its own line; what is left is a short note under it. */

type Criterion = {
  key: string;
  label: string;
  short: string;
  value: number | null;
  quote: string | null;
  note: string;
};

function splitRationale(text: string | undefined): { quote: string | null; note: string } {
  if (!text) return { quote: null, note: "" };
  const quotes = [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1].trim());
  const quote = quotes.sort((a, b) => b.length - a.length)[0] ?? null;
  const note = text
    .replace(/"[^"]*"/g, "")
    .replace(/Stated in the documents:?/gi, "")
    .replace(/\(people on site:[^)]*\)/gi, "")
    .replace(/\s*→\s*\d+[^.]*\.?/g, ".")
    .replace(/:\s*\./g, ".")
    .replace(/\s+\./g, ".")
    .replace(/\.{2,}/g, ".")
    .replace(/\s{2,}/g, " ")
    .replace(/[\s:.;]+$/, "")
    .trim();
  return { quote, note };
}

function criteriaOf(row: DashboardRow): Criterion[] {
  const rationale: Record<string, string> = row.rationale ?? {};
  return AXES.filter((a) => a.key !== "score_overall").map((a) => ({
    key: a.key,
    label: a.label,
    short: a.short,
    value: row[a.key] as number | null,
    ...splitRationale(rationale[a.rationale]),
  }));
}

/** The criteria that pull the score down, worst first. */
function againstOf(row: DashboardRow) {
  return criteriaOf(row)
    .filter((c) => c.value !== null && c.value <= 2)
    .sort((a, b) => (a.value ?? 0) - (b.value ?? 0));
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Not reviewed",
  go: "Go",
  skip: "Skip",
};

/** The team's decision as a fact: a dot and a word, never a control. */
function TeamDecision({ row }: { row: DashboardRow }) {
  const status = row.status ?? "pending";
  const dot =
    status === "go"
      ? "var(--color-brand-600)"
      : status === "skip"
        ? "var(--color-ink-500)"
        : "transparent";
  return (
    <div className="min-w-0">
      <span className="inline-flex items-center gap-2 text-[14px] text-ink-900">
        <span
          aria-hidden
          className="h-2 w-2 shrink-0 rounded-full"
          style={{
            background: dot,
            boxShadow: status === "pending" ? "inset 0 0 0 1.5px var(--color-ink-400)" : undefined,
          }}
        />
        {STATUS_LABEL[status] ?? status}
      </span>
      {row.proposal_result && (
        <div className="mt-0.5 truncate pl-4 text-[12px] text-ink-500" title={row.proposal_result}>
          {row.proposal_result}
        </div>
      )}
    </div>
  );
}

function Closes({ iso }: { iso: string | null }) {
  const d = dday(iso);
  const urgent = d !== null && d >= 0 && d <= 7;
  return (
    <div>
      <div className="tnum text-[14px] text-ink-900">{fmtDate(iso)}</div>
      <div
        className="tnum text-[12px]"
        style={{ color: urgent ? "var(--color-s3-text)" : "var(--color-ink-500)" }}
      >
        {d === null ? "No date" : d < 0 ? "Closed" : d === 0 ? "Today" : d === 1 ? "1 day" : `${d} days`}
      </div>
    </div>
  );
}

/**
 * Columns shared by the header and every row, so the list reads as a table.
 *
 * The notice reference only gets a column of its own at `xl`. Below that the
 * six existing columns already leave the title about 140px, and a title is
 * the thing you actually read; the reference folds into the line under it
 * instead. Both cells are display:none at their other size, so the grid
 * places six items into six columns or seven into seven.
 */
const COLS =
  "grid grid-cols-[44px_minmax(0,1fr)_32px] gap-x-4 lg:grid-cols-[44px_minmax(0,1fr)_96px_80px_148px_32px] xl:grid-cols-[44px_minmax(0,1fr)_116px_96px_80px_148px_32px]";

export function NoticeListHeader() {
  return (
    <div
      className={`${COLS} hidden border-b border-ink-200 px-5 py-2.5 text-[12px] text-ink-500 lg:grid`}
    >
      <span>Score</span>
      <span>Tender</span>
      <span className="hidden xl:block">Reference</span>
      <span>Closes</span>
      <span className="text-right">Value</span>
      <span>Team decision</span>
      <span />
    </div>
  );
}

export default function NoticeCard({
  row,
  onPatch,
  siblings = 0,
}: {
  row: DashboardRow;
  onPatch: (noticeId: string, patch: ReviewPatch) => void;
  /** How many other tenders share this title — flagged, not merged. */
  siblings?: number;
}) {
  const [open, setOpen] = useState(false);
  // 140ms is the `depart` duration `.animate-reveal` uses on the way out.
  const detail = useExit(open, 140);
  const budget = row.budget_estimate ?? row.budget_amount ?? row.estimated_price;
  const orgType = row.review_org_type ?? row.org_type;
  const against = againstOf(row);
  const toggle = () => setOpen((o) => !o);
  const detailId = `detail-${row.id}`;

  return (
    <article
      data-row
      className={`animate-rise transition-colors ${open ? "bg-surface" : "hover:bg-ink-50"}`}
    >
      <div className={`${COLS} items-start px-5 py-4 lg:items-center`}>
        <ScoreRing total={row.total} max={row.max_possible} size={44} />

        <div className="min-w-0">
          <h3 className="text-[16px] leading-snug text-ink-900">
            {/* The title opens the review. The source portal is one click
                further, inside it. */}
            <button
              type="button"
              onClick={toggle}
              aria-expanded={open}
              aria-controls={detailId}
              data-no-press
              className="text-left transition-colors hover:text-brand-700"
            >
              {tenderName(row.title)}
            </button>
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-500">
            <span className="text-ink-600">
              {row.notice_institution || row.demand_institution || "Buying authority unknown"}
            </span>
            <span aria-hidden className="xl:hidden">·</span>
            <span className="tnum xl:hidden">{row.id}</span>
            {orgType && <span aria-hidden>·</span>}
            {orgType && <span>{orgType}</span>}
            {row.needs_review && <Badge kind="status" tone="var(--color-s3)">Needs review</Badge>}
            {siblings > 0 && (
              <span title="Several tenders share this title. They may be separate lots or a re-issue, so check each one.">
                · {siblings + 1} with this title
              </span>
            )}
          </div>
          {against.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-x-3 text-[13px] text-ink-600">
              {against.map((c) => (
                <span key={c.key} className="whitespace-nowrap">
                  {c.label}{" "}
                  <span className="tnum text-brand-700">{c.value}/5</span>
                </span>
              ))}
            </div>
          )}
          {/* Below lg the columns fold into one line under the title. */}
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-600 lg:hidden">
            <span className="tnum">Closes {fmtDate(row.closes_at)}</span>
            <span className="tnum text-ink-900">{fmtMoney(budget)}</span>
            <TeamDecision row={row} />
          </div>
        </div>

        {/* The number the buying authority files this tender under. It is
            what someone searching the source portal, or quoting the tender in
            an email, actually types. */}
        <div className="tnum hidden text-[12px] leading-snug text-ink-500 xl:block">
          {row.id}
        </div>
        <div className="hidden lg:block">
          <Closes iso={row.closes_at} />
        </div>
        <div className="tnum hidden text-right text-[14px] text-ink-900 lg:block">
          {fmtMoney(budget)}
        </div>
        <div className="hidden lg:block">
          <TeamDecision row={row} />
        </div>

        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={detailId}
          aria-label={open ? "Close the review" : "Open the review"}
          className="grid h-8 w-8 place-items-center rounded-lg text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-900"
        >
          <Chevron up={open} />
        </button>
      </div>

      {detail.render && (
        <div
          id={detailId}
          data-state={detail.state}
          className="animate-reveal border-t border-ink-200 px-5 pb-6 pt-6"
        >
          <NoticeDetail row={row} onPatch={onPatch} />
        </div>
      )}
    </article>
  );
}

/**
 * The review of one tender. The card and the table both open this, so it is
 * one component.
 *
 * It answers one question in order: why did it score what it scored, and does
 * the team agree? The criteria that pulled the score down come first, each
 * with the line from the documents it rests on. The decision sits beside that
 * evidence, with the team's comments. Everything else is one click away.
 */
export function NoticeDetail({
  row,
  onPatch,
}: {
  row: DashboardRow;
  onPatch: (noticeId: string, patch: ReviewPatch) => void;
}) {
  const criteria = criteriaOf(row);
  const against = againstOf(row);
  const lead =
    against.length > 0
      ? against
      : criteria
          .filter((c) => c.value !== null && c.value <= 3)
          .sort((a, b) => (a.value ?? 0) - (b.value ?? 0))
          .slice(0, 2);
  const favour = criteria.filter(
    (c) => c.value !== null && c.value >= 4 && !lead.some((l) => l.key === c.key),
  );

  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        {row.needs_review && (
          <div className="mb-6">
            <ReviewFlag row={row} onPatch={onPatch} />
          </div>
        )}

        <h4 className="text-[13px] text-ink-500">
          {against.length > 0
            ? "What holds the score down"
            : lead.length > 0
              ? "Where it scores lowest"
              : "Every criterion scored 4 or 5"}
        </h4>
        <ul className="mt-4 space-y-7">
          {lead.map((c) => (
            <Evidence key={c.key} c={c} />
          ))}
        </ul>

        {(favour.length > 0 || row.kpi_issue) && (
          <div className="mt-8 border-t border-ink-200 pt-6">
            {favour.length > 0 && (
              <>
                <h4 className="text-[13px] text-ink-500">In its favour</h4>
                <ul className="mt-3 space-y-2">
                  {favour.map((c) => (
                    <li key={c.key} className="flex flex-col gap-x-3 text-[14px] leading-relaxed sm:flex-row">
                      <span className="shrink-0 text-ink-900 sm:w-52">
                        {c.label} <span className="tnum text-ink-500">{c.value}/5</span>
                      </span>
                      <span className="min-w-0 text-ink-600">{c.note || "—"}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {row.kpi_issue && (
              <p className={`text-[14px] text-ink-600 ${favour.length > 0 ? "mt-4" : ""}`}>
                <span className="text-ink-900">Committed target</span> · {row.kpi_issue}
              </p>
            )}
          </div>
        )}
      </div>

      <aside className="min-w-0 space-y-6 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
        <DecisionPanel row={row} onPatch={onPatch} />
        <Comments noticeId={row.id} />
      </aside>

      <div className="min-w-0 border-t border-ink-200 lg:col-start-1">
        <More title="All criteria" meta={`${row.total ?? "–"} of ${row.max_possible ?? "–"}`}>
          <ul className="divide-y divide-ink-100">
            {AXES.map((a) => (
              <li key={a.key} className="flex items-start gap-3 py-2.5">
                <ScorePill value={row[a.key] as number | null} />
                <div className="min-w-0 flex-1 pt-[2px]">
                  <div className="text-[13px] text-ink-900">{a.label}</div>
                  <div className="prose-body text-[13px] text-ink-600">
                    {(row.rationale ?? {})[a.rationale] ?? "—"}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-500">
            A criterion with no evidence is left unscored and dropped from the denominator, which
            is why the maximum is not always 30.
          </p>
        </More>
        <More title="Contract and tender">
          <ContractFacts row={row} />
        </More>
        <More title="Where this came from">
          <SourceFacts row={row} />
        </More>
        <More title="Documents" meta={docMeta(row)}>
          <DocumentPanel row={row} bare />
        </More>
        <div className="border-t border-ink-200 pt-4">
          <AuditTrail noticeId={row.id} />
        </div>
      </div>
    </div>
  );
}

function docMeta(row: DashboardRow) {
  const total = row.attachment_count ?? 0;
  const parsed = row.attachment_parsed ?? 0;
  if (total === 0) return "none attached";
  if (parsed === total) return `${total} read`;
  return `${parsed} of ${total} read`;
}

/** One criterion: its name and score, then the line from the documents. */
function Evidence({ c }: { c: Criterion }) {
  const weak = c.value !== null && c.value <= 2;
  return (
    <li>
      <div className="flex items-baseline gap-2.5">
        <span className="text-[16px] text-ink-900">{c.label}</span>
        <span
          className="tnum text-[16px]"
          style={{ color: weak ? "var(--color-brand-700)" : "var(--color-ink-600)" }}
        >
          {c.value ?? "–"}/5
        </span>
      </div>
      {c.quote && (
        <blockquote className="mt-2 max-w-[62ch] border-l-2 border-ink-300 pl-4 text-[14px] leading-[1.65] text-ink-800">
          “{c.quote.replace(/[.,;:\s]+$/, "")}.”
        </blockquote>
      )}
      {c.note && (
        <p className={`max-w-[62ch] text-[13px] text-ink-500 ${c.quote ? "mt-1.5 pl-[18px]" : "mt-1"}`}>
          {c.note}
        </p>
      )}
    </li>
  );
}

const DECISIONS = [
  { value: "pending", label: "Not reviewed" },
  { value: "go", label: "Go" },
  { value: "skip", label: "Skip" },
];

/**
 * The screener's recommendation and the team's decision, side by side and
 * never merged: one is a calculation, the other is a judgement.
 */
function DecisionPanel({
  row,
  onPatch,
}: {
  row: DashboardRow;
  onPatch: (noticeId: string, patch: ReviewPatch) => void;
}) {
  const grade = gradeOf(row.total, row.max_possible);
  const status = row.status ?? "pending";

  return (
    <div className="rounded-xl bg-ink-50 p-5">
      <dl className="grid grid-cols-2 gap-4">
        <div>
          <dt className="text-[12px] text-ink-500">Screener</dt>
          <dd className="mt-1 text-[14px] leading-snug text-ink-900">{grade.label}</dd>
          <dd className="tnum text-[13px] text-ink-500">
            {row.total ?? "–"} of {row.max_possible ?? "–"}
          </dd>
        </div>
        <div>
          <dt className="text-[12px] text-ink-500">Team decision</dt>
          <dd className="mt-1 text-[14px] leading-snug text-ink-900">
            {STATUS_LABEL[status] ?? status}
          </dd>
          {row.reviewed_by && (
            <dd className="text-[13px] text-ink-500">
              {row.reviewed_by}
              {row.reviewed_at && <>, {fmtDate(row.reviewed_at)}</>}
            </dd>
          )}
        </div>
      </dl>

      <div role="radiogroup" aria-label="Team decision" className="mt-5 grid grid-cols-[1.4fr_1fr_1fr] gap-1.5">
        {DECISIONS.map((d) => {
          const on = status === d.value;
          const style = !on
            ? "border-ink-200 bg-surface text-ink-700 hover:border-ink-300"
            : d.value === "go"
              ? "border-brand-600 bg-brand-600 text-on-solid"
              : d.value === "skip"
                ? "border-ink-900 bg-ink-900 text-on-solid"
                : "border-ink-400 bg-surface text-ink-900";
          return (
            <button
              key={d.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => !on && onPatch(row.id, { status: d.value })}
              className={`h-9 whitespace-nowrap rounded-lg border px-2 text-[13px] transition-colors ${style}`}
            >
              {d.label}
            </button>
          );
        })}
      </div>

      {status === "go" && (
        <div className="mt-3">
          <Select
            value={row.proposal_result ?? ""}
            ariaLabel="Outcome"
            onChange={(v) => onPatch(row.id, { proposalResult: v })}
            options={RESULT_OPTIONS.map((o) => ({ value: o, label: o || "Outcome not recorded" }))}
          />
        </div>
      )}

      {row.review_due && (
        <p className="mt-3 text-[12px] text-ink-500">Review by {fmtDateFull(row.review_due)}</p>
      )}
      {row.override_reason && (
        <p className="mt-3 text-[13px] text-ink-700">
          <span className="text-ink-500">Reviewer override · </span>
          {row.override_reason}
        </p>
      )}

      <label className="mt-4 block">
        <span className="mb-1 block text-[12px] text-ink-500">Internal note</span>
        <textarea
          defaultValue={row.memo ?? ""}
          onBlur={(e) => onPatch(row.id, { memo: e.target.value })}
          rows={2}
          placeholder="Saved when you click away"
          className="w-full resize-y rounded-lg border border-ink-200 bg-surface px-3 py-2 text-[13px] leading-relaxed transition-colors placeholder:text-ink-500 hover:border-ink-300 focus:border-brand-500"
        />
      </label>
    </div>
  );
}

/** A section that stays closed until it is wanted. */
function More({
  title,
  meta,
  children,
}: {
  title: string;
  meta?: string;
  children: React.ReactNode;
}) {
  return (
    <details className="group border-b border-ink-200 last:border-b-0">
      <summary className="flex cursor-pointer list-none items-center gap-2 py-3.5 text-[14px] text-ink-900 [&::-webkit-details-marker]:hidden">
        {title}
        {meta && <span className="tnum text-[13px] font-normal text-ink-500">{meta}</span>}
        <Chevron className="ml-auto text-ink-500 transition-transform duration-200 group-open:rotate-180" />
      </summary>
      <div className="pb-5">{children}</div>
    </details>
  );
}

function ContractFacts({ row }: { row: DashboardRow }) {
  const orgType = row.review_org_type ?? row.org_type;
  const d = dday(row.closes_at);
  return (
    <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Contract period">{row.project_period || "—"}</Field>
      <Field label="Team required">
        {row.staff_count !== null ? `${row.staff_count}` : "not stated"}
      </Field>
      <Field label="Notes">{row.notes || "—"}</Field>
      <Field label="Buying authority">{row.notice_institution || "—"}</Field>
      {row.demand_institution && row.demand_institution !== row.notice_institution && (
        <Field label="End user">{row.demand_institution}</Field>
      )}
      <Field label="Buyer type">{orgType || "—"}</Field>
      <Field label="Allocated budget">{fmtMoney(row.budget_amount)}</Field>
      <Field label="Estimated price">{fmtMoney(row.estimated_price)}</Field>
      <Field label="Award method">{row.contract_method || "—"}</Field>
      <Field label="Submission">{row.bid_method || "—"}</Field>
      <Field label="Closes">
        {fmtDateFull(row.closes_at)}
        {d !== null && (
          <span className="ml-1 text-ink-500">({d < 0 ? "closed" : `${d} days left`})</span>
        )}
      </Field>
      <Field label="Bids opened">{fmtDateFull(row.opens_at)}</Field>
      <Field label="Reference">
        <span className="tnum">{row.id}</span>
      </Field>
      <div className="flex items-end">
        <a
          href={row.detail_url ?? "#"}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[13px] text-brand-700 hover:underline"
        >
          Open on the source portal ↗
        </a>
      </div>
    </div>
  );
}

/**
 * The screener's own uncertainty, made actionable.
 *
 * Rules read intent worse than a person does, so when the evidence is thin the
 * engine says so instead of committing. Clearing the flag is deliberate — it is
 * what the "needs review" filter counts, so it must not clear itself just
 * because somebody opened the row.
 */
function ReviewFlag({
  row,
  onPatch,
}: {
  row: DashboardRow;
  onPatch: (noticeId: string, patch: ReviewPatch) => void;
}) {
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);

  return (
    <div
      className="rounded-lg border px-3.5 py-3"
      style={{ borderColor: "var(--color-s3)", background: "var(--color-s3-tint)" }}
    >
      <p className="text-[13px]" style={{ color: "var(--color-s3-text)" }}>
        The screener flagged this for a person
      </p>
      <p className="prose-body mt-1 text-[13px]" style={{ color: "var(--color-s3-text)" }}>
        {/* The flag's own reason, not the generic evidence line — this is the
            text the acknowledgement is recorded against. */}
        {/* The reasons are assembled as clauses, so the first one arrives
            lowercase. It is a sentence here. */}
        {capitalise(
          row.needs_review_reason || row.rationale?.["Evidence"] || "Evidence was incomplete.",
        )}
      </p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button
          onClick={() => onPatch(row.id, { acknowledge: true })}
          className="rounded-lg bg-ink-900 px-3 py-1.5 text-[12px] text-on-solid transition-colors hover:bg-ink-700"
        >
          I have checked this
        </button>
        <button
          onClick={() => setOpen(!open)}
          className="rounded-lg border border-ink-300 bg-surface px-3 py-1.5 text-[12px] text-ink-700 transition-colors hover:bg-ink-50"
        >
          {open ? "Cancel" : "Record an override"}
        </button>
      </div>
      {open && (
        <div className="mt-2.5">
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            placeholder="What did you conclude, and on what evidence?"
            className="w-full resize-y rounded-lg border border-ink-200 bg-surface px-2.5 py-2 text-[13px] leading-relaxed placeholder:text-ink-500 focus:border-brand-500"
          />
          <button
            onClick={() => {
              if (!reason.trim()) return;
              onPatch(row.id, { overrideReason: reason.trim(), acknowledge: true });
              setOpen(false);
            }}
            disabled={!reason.trim()}
            className="mt-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-[12px] text-on-solid transition-colors hover:bg-brand-700 disabled:bg-ink-300"
          >
            Save override
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * **Why this tender is on the list at all.**
 *
 * Without it, answering that meant reading the code — so when the list looked
 * empty, there was no way to tell whether intake had broken or there genuinely
 * were no tenders.
 *
 * Two separate facts, deliberately not merged:
 *  - Intake route: recorded **when it was collected**. Later keyword edits do
 *    not rewrite history.
 *  - Matching keywords: recomputed from **the current settings** on every read,
 *    so a keyword change is visible immediately.
 */
function SourceFacts({ row }: { row: DashboardRow }) {
  const via = (row.collected_via ?? "")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  const matched = row.matched_keywords ?? [];
  const unknown = via.length === 0;

  const inScope = row.rationale?.["In scope"];

  return (
      <div className="space-y-4">
        {inScope && <p className="max-w-[72ch] text-[13px] text-ink-700">{inScope}</p>}
        <div>
          <div className="mb-1.5 text-[12px] text-ink-500">
            Intake route
          </div>
          {unknown ? (
            <p className="text-[12px] text-ink-500">
              Collected before the route was recorded — it will be filled in on the next run.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {via.map((v) => (
                <span
                  key={v}
                  title={
                    v === "Date sweep"
                      ? "Picked up while sweeping every services tender in the date range"
                      : `Picked up by a title search for "${v}"`
                  }
                  // Both routes are facts about the past, so neither takes the
                  // accent — that is for things you act on. The keyword is the
                  // part worth reading, so it carries the only ink.
                  className="rounded-md border border-ink-200 bg-surface px-2 py-0.5 text-[12px] text-ink-600"
                >
                  {v === "Date sweep" ? "Whole-range sweep" : `Keyword search · ${v}`}
                </span>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="mb-1.5 text-[12px] text-ink-500">
            Keywords matching the title · current settings
          </div>
          {matched.length === 0 ? (
            <p className="text-[12px] text-ink-500">
              Nothing matches under the current settings — this may be a tender that stayed after a
              keyword was removed.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {matched.map((k) => (
                <span
                  key={k}
                  className="rounded-md border border-ink-200 px-2 py-0.5 text-[12px] text-ink-700"
                >
                  {k}
                </span>
              ))}
            </div>
          )}
          <a
            href="/settings"
            className="mt-2 inline-block text-[12px] text-brand-600 hover:underline"
          >
            Edit keywords →
          </a>
        </div>
      </div>
  );
}

/** First letter up, the rest untouched — the clauses carry their own casing. */
function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-2 text-[12px] text-ink-500">{title}</h4>
      {children}
    </div>
  );
}
