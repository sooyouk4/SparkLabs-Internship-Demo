"use client";

import { useState } from "react";
import type { DashboardRow } from "@/lib/types";
import Comments from "./comments";
import DocumentPanel from "./document-panel";
import AuditTrail from "./audit-trail";
import {
  AXES,
  Badge,
  DdayChip,
  Field,
  RESULT_OPTIONS,
  STATUS_OPTIONS,
  ScoreMeter,
  ScorePill,
  ScoreRing,
  Select,
  dday,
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

/**
 * Attachment state.
 *
 * Shows how many of how many were actually read, without rounding it off — the
 * confidence of the on-site, KPI and cost-share scores rests on this number.
 */
function AttachmentNote({ row }: { row: DashboardRow }) {
  const total = row.attachment_count ?? 0;
  const parsed = row.attachment_parsed ?? 0;

  if (total === 0) return <Meta label="Documents" value="none" muted />;
  if (parsed === 0) return <Meta label="Documents" value={`${total}, none readable`} warn />;
  if (parsed < total) return <Meta label="Documents" value={`${parsed} of ${total} read`} warn />;
  return <Meta label="Documents" value={`${total} read`} />;
}

/** One piece of card metadata — small quiet label, solid value. */
function Meta({
  label,
  value,
  warn = false,
  muted = false,
  strong = false,
}: {
  label: string;
  value: string;
  warn?: boolean;
  muted?: boolean;
  strong?: boolean;
}) {
  return (
    <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
      <span className="text-[12px] text-ink-500">{label}</span>
      <span
        className={
          strong
            ? "tnum text-[13px] font-medium text-ink-900"
            : warn
              ? "text-[12px] font-semibold text-[var(--color-s3-text)]"
              : muted
                ? "text-[12px] text-ink-500"
                : "text-[12px] font-medium text-ink-700"
        }
      >
        {value}
      </span>
    </span>
  );
}

export default function NoticeCard({
  row,
  index = 0,
  onPatch,
  siblings = 0,
}: {
  row: DashboardRow;
  index?: number;
  onPatch: (noticeId: string, patch: ReviewPatch) => void;
  /** How many other tenders share this title — flagged, not merged. */
  siblings?: number;
}) {
  const [open, setOpen] = useState(false);
  const grade = gradeOf(row.total, row.max_possible);
  const budget = row.budget_estimate ?? row.budget_amount ?? row.estimated_price;
  const orgType = row.review_org_type ?? row.org_type;
  const skipped = row.status === "skip";
  const going = row.status === "go";

  return (
    <article
      data-row
      className={`animate-rise group relative transition-colors duration-150
        ${skipped ? "bg-ink-50" : "hover:bg-ink-50"}`}
      style={{ animationDelay: `${Math.min(index, 8) * 28}ms` }}
    >
      {/* Grade accent — the only colour signal while scanning down the list. */}
      <span
        aria-hidden
        className="absolute left-0 top-0 h-full w-[3px]"
        style={{ background: grade.tone.solid, opacity: row.total === null ? 0.25 : 1 }}
      />

      {/*
        Clicking anywhere on the card used to expand it. The card contains the
        decision and outcome selects, so changing a value expanded the card by
        accident — and nothing indicated that clicking would expand it at all.
        There is one way to expand: the button.
      */}
      <div className="flex flex-wrap gap-x-5 gap-y-4 py-4 pl-5 pr-4 lg:flex-nowrap">
        {/* ── Score ── */}
        {/* Wide enough for "Not recommended" to break between words rather than
            inside one — a hyphenless mid-word break reads as a rendering fault. */}
        <div className="flex w-20 shrink-0 flex-col items-center gap-1.5">
          <ScoreRing total={row.total} max={row.max_possible} />
          {/* The ring and the rule down the left edge already carry the grade
              in colour. A third copy in the same hue is not a signal. */}
          <span className="text-center text-[12px] leading-tight text-ink-500 [overflow-wrap:normal]">
            {grade.label}
          </span>
        </div>

        {/* ── Body ── */}
        <div className="min-w-0 flex-1">
          {/* Row 1: authority and deadline */}
          <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            {skipped && (
              <span className="rounded-md bg-ink-200 px-1.5 py-0.5 text-[12px] font-medium text-ink-600">
                Skipped
              </span>
            )}
            {row.needs_review && <Badge kind="status" tone="var(--color-s3)">Needs review</Badge>}
            {orgType && <Badge>{orgType}</Badge>}
            <span className="text-[12px] font-semibold text-ink-600">
              {row.notice_institution || row.demand_institution || "Buying authority unknown"}
            </span>
            <span className="text-ink-200">|</span>
            <DdayChip iso={row.closes_at} />
            <span className="text-[12px] text-ink-500">closes {fmtDateFull(row.closes_at)}</span>
            {/* The reference is how a tender is named in every email and
                proposal about it. It was buried three panels deep. */}
            <span className="tnum font-mono text-[12px] text-ink-500" title="Tender reference">
              {row.id}
            </span>
            {siblings > 0 && (
              <span
                title="Several tenders share this title. They may be separate lots or a re-issue, so check each one."
                className="rounded-md bg-ink-100 px-1.5 py-0.5 text-[12px] font-medium text-ink-600"
              >
                {siblings + 1} with this title
              </span>
            )}
          </div>

          {/* Row 2: title */}
          <h3 className="tight text-[16px] font-medium leading-snug text-ink-900">
            <a
              href={row.detail_url ?? "#"}
              target="_blank"
              rel="noreferrer"
              className="decoration-ink-300 decoration-1 underline-offset-[3px] hover:underline"
            >
              {tenderName(row.title)}
            </a>
          </h3>

          {/* Row 3: one-line summary */}
          {row.summary && (
            <p className="prose-body mt-1 line-clamp-2 text-[13px] text-ink-500">{row.summary}</p>
          )}

          {/* Row 4: metadata */}
          <div className="mt-2.5 flex flex-wrap items-baseline gap-x-4 gap-y-1.5">
            <Meta label="Value" value={fmtMoney(budget)} strong />
            {row.project_period && <Meta label="Period" value={row.project_period} />}
            {row.staff_count !== null && <Meta label="Team" value={`${row.staff_count}`} />}
            <AttachmentNote row={row} />
          </div>

          {/* Row 5: scorecard and tags */}
          <div className="mt-3.5 flex flex-wrap items-end gap-x-6 gap-y-3">
            <ScoreMeter row={row as unknown as Record<string, unknown>} />
            <div className="flex flex-wrap gap-1.5">
              {row.kpi_issue && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-md border border-ink-200 px-2 py-0.5 text-[12px] text-ink-600"
                >
                  {/* A filled amber field made this the brightest thing on a
                      card that is doing well. It is a "watch this", not a
                      problem, so the colour shrinks to a dot. */}
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ background: "var(--color-s3)" }}
                  />
                  KPI · {row.kpi_issue}
                </span>
              )}
              {row.notes && (
                <span className="rounded-md bg-ink-100 px-2 py-0.5 text-[12px] text-ink-600">
                  {row.notes}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* ── Review rail ── */}
        <div className="flex w-full shrink-0 flex-col gap-2 border-t border-ink-100 pt-3.5 lg:w-[204px] lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
          <Select
            value={row.status ?? "pending"}
            ariaLabel="Decision"
            onChange={(v) => onPatch(row.id, { status: v })}
            options={STATUS_OPTIONS}
            accent={going}
          />
          <Select
            value={row.proposal_result ?? ""}
            ariaLabel="Outcome"
            onChange={(v) => onPatch(row.id, { proposalResult: v })}
            options={RESULT_OPTIONS.map((o) => ({ value: o, label: o || "Outcome —" }))}
          />
          <div className="flex gap-1.5">
            <button
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              title="Show the per-criterion rationale, the documents, team comments and the history"
              className="flex-1 rounded-lg bg-ink-900 px-2 py-2 text-[12px] font-semibold text-on-solid transition hover:bg-ink-700"
            >
              {open ? "Hide detail" : "Show detail"}
            </button>
            <a
              href={row.detail_url ?? "#"}
              target="_blank"
              rel="noreferrer"
              aria-label="Open the tender on the source portal"
              title="Open on the source portal"
              className="grid w-9 place-items-center rounded-lg border border-ink-200 text-ink-500 transition hover:border-ink-300 hover:bg-ink-50 hover:text-ink-700"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path
                  d="M6 3h7v7M13 3L5.5 10.5M11 13H3V5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </a>
          </div>
        </div>
      </div>

      {/* ── Expanded detail ── */}
      {open && (
        <div className="animate-reveal border-t border-ink-200 bg-ink-50 px-5 py-5 pl-5">
          <NoticeDetail row={row} onPatch={onPatch} />
        </div>
      )}
    </article>
  );
}

/**
 * The tender detail body. The card's expanded area and the table's detail row
 * must show the same thing, so it is one component — otherwise only one of them
 * gets fixed.
 */
export function NoticeDetail({
  row,
  onPatch,
}: {
  row: DashboardRow;
  onPatch: (noticeId: string, patch: ReviewPatch) => void;
}) {
  const grade = gradeOf(row.total, row.max_possible);
  const rationale: Record<string, string> = row.rationale ?? {};
  const orgType = row.review_org_type ?? row.org_type;
  const d = dday(row.closes_at);

  return (
    <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
      {/* Left: why this score */}
      <div className="space-y-5">
        {row.needs_review && <ReviewFlag row={row} onPatch={onPatch} />}

        <SourceSection row={row} />

        <Section title="Screening rationale">
          <p
            className="prose-body border-l-2 pl-3.5 text-[14px] text-ink-800"
            style={{ borderColor: grade.tone.solid }}
          >
            {row.recommendation ?? "Not screened yet."}
          </p>
          {rationale["In scope"] && (
            <p className="prose-body mt-3 rounded-lg border border-ink-200 bg-surface px-3.5 py-3 text-[13px] text-ink-600">
              {/* The label and the sentence ran together as "In scope Core
                  keyword…". It is a heading, so it sits on its own line. */}
              <span className="mb-1 block text-[12px] text-ink-500">In scope</span>
              {rationale["In scope"]}
            </p>
          )}
        </Section>

        <Section title={`Per criterion · ${row.total ?? "-"} of ${row.max_possible ?? "-"}`}>
          <ul className="divide-y divide-ink-200 overflow-hidden rounded-lg border border-ink-200 bg-surface">
            {AXES.map((a) => (
              <li key={a.key} className="flex items-start gap-3 px-3.5 py-3">
                <ScorePill value={row[a.key] as number | null} />
                <div className="min-w-0 flex-1 pt-[1px]">
                  <div className="mb-0.5 text-[12px] font-medium text-ink-500">{a.label}</div>
                  <div className="prose-body text-[13px] text-ink-700">
                    {rationale[a.rationale] ?? "—"}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-500">
            A criterion with no evidence is left <b>unscored</b> and dropped from the denominator —
            which is why the maximum is not always 30.
          </p>
        </Section>

        <DocumentPanel row={row} />

        <AuditTrail noticeId={row.id} />
      </div>

      {/* Right: everything the review sheet carried */}
      <div className="space-y-5">
        <Panel title="Engagement">
          <Field label="Contract period">{row.project_period || "—"}</Field>
          <Field label="KPI to watch">{row.kpi_issue || "—"}</Field>
          <Field label="Notes">{row.notes || "—"}</Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Team required">
              {row.staff_count !== null ? `${row.staff_count}` : "not stated"}
            </Field>
            <Field label="Buyer type">{orgType || "—"}</Field>
          </div>
        </Panel>

        <Panel title="Tender">
          <Field label="Buying authority">{row.notice_institution || "—"}</Field>
          {row.demand_institution && row.demand_institution !== row.notice_institution && (
            <Field label="End user">{row.demand_institution}</Field>
          )}
          <div className="grid grid-cols-2 gap-4">
            <Field label="Allocated budget">{fmtMoney(row.budget_amount)}</Field>
            <Field label="Estimated price">{fmtMoney(row.estimated_price)}</Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Award method">{row.contract_method || "—"}</Field>
            <Field label="Submission">{row.bid_method || "—"}</Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Closes">
              {fmtDateFull(row.closes_at)}
              {d !== null && (
                <span className="ml-1 text-ink-500">
                  ({d < 0 ? "closed" : `${d} days left`})
                </span>
              )}
            </Field>
            <Field label="Bids opened">{fmtDateFull(row.opens_at)}</Field>
          </div>
          <Field label="Reference">
            <span className="tnum text-[12px] text-ink-500">{row.id}</span>
          </Field>
          <a
            href={row.detail_url ?? "#"}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand-600 hover:underline"
          >
            Open on the source portal ↗
          </a>
        </Panel>

        <Comments noticeId={row.id} />

        <Panel title="Review">
          <Field label="Review by">{fmtDateFull(row.review_due)}</Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Decision">
              {STATUS_OPTIONS.find((o) => o.value === (row.status ?? "pending"))?.label}
            </Field>
            <Field label="Outcome">{row.proposal_result || "—"}</Field>
          </div>
          {row.reviewed_by && (
            <Field label="Last changed by">
              {row.reviewed_by}
              {row.reviewed_at && (
                <span className="ml-1 text-ink-500">on {fmtDateFull(row.reviewed_at)}</span>
              )}
            </Field>
          )}
          {row.override_reason && (
            <Field label="Reviewer override">{row.override_reason}</Field>
          )}
          <div>
            <div className="mb-1 text-[12px] font-medium text-ink-500">
              Internal note
            </div>
            <textarea
              defaultValue={row.memo ?? ""}
              onBlur={(e) => onPatch(row.id, { memo: e.target.value })}
              rows={3}
              placeholder="Saved when you click away"
              className="w-full resize-y rounded-lg border border-ink-200 px-2.5 py-2 text-[13px] leading-relaxed transition placeholder:text-ink-500 hover:border-ink-300 focus:border-brand-500"
            />
          </div>
        </Panel>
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
      <p className="text-[13px] font-medium" style={{ color: "var(--color-s3-text)" }}>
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
          className="rounded-lg bg-ink-900 px-3 py-1.5 text-[12px] font-semibold text-on-solid transition hover:bg-ink-700"
        >
          I have checked this
        </button>
        <button
          onClick={() => setOpen(!open)}
          className="rounded-lg border border-ink-300 bg-surface px-3 py-1.5 text-[12px] font-semibold text-ink-700 transition hover:bg-ink-50"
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
            className="mt-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-[12px] font-semibold text-on-solid transition hover:bg-brand-700 disabled:bg-ink-300"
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
function SourceSection({ row }: { row: DashboardRow }) {
  const via = (row.collected_via ?? "")
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  const matched = row.matched_keywords ?? [];
  const unknown = via.length === 0;

  return (
    <Section title="Where this came from">
      <div className="space-y-2.5 rounded-lg border border-ink-200 bg-surface px-3.5 py-3">
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-ink-500">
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
                  className="rounded-[4px] border border-ink-200 bg-surface px-2 py-0.5 text-[12px] text-ink-600"
                >
                  {v === "Date sweep" ? "Whole-range sweep" : `Keyword search · ${v}`}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-ink-100 pt-2.5">
          <div className="mb-1.5 text-[12px] font-medium text-ink-500">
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
                  className="rounded-md border border-ink-200 px-2 py-0.5 text-[12px] font-semibold text-ink-700"
                >
                  {k}
                </span>
              ))}
            </div>
          )}
          <a
            href="/settings"
            className="mt-2 inline-block text-[12px] font-semibold text-brand-600 hover:underline"
          >
            Edit keywords →
          </a>
        </div>
      </div>
    </Section>
  );
}

/** First letter up, the rest untouched — the clauses carry their own casing. */
function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-2 text-[12px] font-medium text-ink-500">{title}</h4>
      {children}
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-2 text-[12px] font-medium text-ink-500">{title}</h4>
      <div className="space-y-3.5 rounded-lg border border-ink-200 bg-surface p-4">{children}</div>
    </div>
  );
}
