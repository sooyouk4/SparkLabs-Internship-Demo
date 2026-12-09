"use client";

import { useMemo, useState } from "react";
import { Markdown, splitSections } from "./markdown";

/**
 * Editing the rubric and the company profile.
 *
 * Both documents **are the input to screening.** Being able to change how
 * tenders are scored without touching code is the premise of the tool — the
 * operator did that by editing markdown in the repository, but a portfolio
 * company cannot see the repository.
 *
 * Two things hold the layout together.
 *
 *  1. **Reading and editing are separate.** It used to be an always-editable
 *     textarea. People came to read, deleted text by accident, and six thousand
 *     characters of raw markdown were hard to read anyway. Reading is now the
 *     default and "Edit" opens the source.
 *  2. **One heading at a time.** Laid out in full there is no finding anything.
 *     Editing opens the whole document, because screening reads the whole thing
 *     and a partial edit would break it.
 */
export default function DocumentSettings({
  tenantName,
  initialCriteria,
  initialProfile,
  /** Currently falling back to `criteria/*.md` — only the operating workspace does. */
  usingFiles = false,
  readOnly = false,
}: {
  tenantName: string;
  initialCriteria: string;
  initialProfile: string;
  usingFiles?: boolean;
  readOnly?: boolean;
}) {
  const [criteria, setCriteria] = useState(initialCriteria);
  const [profile, setProfile] = useState(initialProfile);
  const [saved, setSaved] = useState({ criteria: initialCriteria, profile: initialProfile });
  /** Only one document is open at a time — saving is one at a time too. */
  const [editing, setEditing] = useState<"criteria" | "profile" | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  /**
   * Save.
   *
   * The API takes both documents. Only the one being edited is sent with a new
   * value; the other is sent as **last saved** — sending the current on-screen
   * value would sweep in an edit that was opened and abandoned.
   */
  async function save(which: "criteria" | "profile") {
    setBusy(true);
    setFlash(null);
    const next = {
      criteriaMd: which === "criteria" ? criteria : saved.criteria,
      profileMd: which === "profile" ? profile : saved.profile,
    };
    try {
      const res = await fetch("/api/onboarding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not save");
      setSaved({ criteria: next.criteriaMd, profile: next.profileMd });
      setEditing(null);
      /**
       * The submission-window, contract-value and headcount scores are computed
       * from the tables in this document. If a table cannot be parsed the
       * **previous numbers stay in force** — saying nothing would leave someone
       * believing they had changed a rule that in fact did not move.
       */
      const warnings: string[] = Array.isArray(json.warnings) ? json.warnings : [];
      setFlash({
        tone: warnings.length > 0 ? "error" : "ok",
        text:
          warnings.length > 0
            ? `Saved, but some tables could not be read — ${warnings.join("; ")}. Those criteria still use the previous numbers.`
            : "Saved. Every tender has been screened again against the new version.",
      });
    } catch (e) {
      setFlash({ tone: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  /** Discard the edit and go back to the last saved state. */
  function cancel() {
    setCriteria(saved.criteria);
    setProfile(saved.profile);
    setEditing(null);
    setFlash(null);
  }

  return (
    <section className="border-t border-ink-100 pt-8">
      <h2 className="px-6 text-base font-medium text-ink-900">{tenantName} — screening documents</h2>
      <p className="mt-1.5 max-w-2xl px-6 text-sm text-ink-500">
        These two documents are what screening reads. To change how tenders are scored, change them
        here — no code and no deploy.
      </p>

      {usingFiles && (
        <p className="mt-4 border-y border-ink-200 bg-ink-100 px-6 py-3 text-sm text-ink-700">
          Currently reading{" "}
          <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-xs">criteria/*.md</code> from
          the repository. Saving here stores a copy on the workspace, which then{" "}
          <b>takes precedence over the file</b>.
        </p>
      )}

      <div role={flash?.tone === "error" ? "alert" : "status"} aria-live="polite">
      {flash && (
        <p
          className="mt-4 border-y px-6 py-3 text-sm"
          style={
            flash.tone === "ok"
              ? {
                  borderColor: "var(--color-s5)",
                  background: "var(--color-s5-tint)",
                  color: "var(--color-s5-text)",
                }
              : {
                  borderColor: "var(--color-danger)",
                  background: "var(--color-danger-tint)",
                  color: "var(--color-danger-text)",
                }
          }
        >
          {flash.text}
        </p>
      )}
      </div>

      <div className="mt-6 space-y-5">
        <Doc
          label="Scoring rubric (30 points)"
          hint="What the six criteria mean, how they are weighted, and which tenders to exclude"
          value={criteria}
          onChange={setCriteria}
          readOnly={readOnly}
          editing={editing === "criteria"}
          onEdit={() => setEditing("criteria")}
          onCancel={cancel}
          onSave={() => save("criteria")}
          busy={busy}
          dirty={criteria !== saved.criteria}
        />
        <Doc
          label="Company profile (evidence for track record)"
          hint={
            profile.trim()
              ? "Engagements delivered and repeat clients. A few accurate facts beat many convincing ones"
              : "Empty — the track-record criterion is currently excluded from scoring"
          }
          value={profile}
          onChange={setProfile}
          readOnly={readOnly}
          warn={!profile.trim()}
          editing={editing === "profile"}
          onEdit={() => setEditing("profile")}
          onCancel={cancel}
          onSave={() => save("profile")}
          busy={busy}
          dirty={profile !== saved.profile}
        />
      </div>
    </section>
  );
}

function Doc({
  label,
  hint,
  value,
  onChange,
  readOnly,
  warn = false,
  editing,
  onEdit,
  onCancel,
  onSave,
  busy,
  dirty,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  readOnly: boolean;
  warn?: boolean;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  busy: boolean;
  dirty: boolean;
}) {
  const sections = useMemo(() => splitSections(value), [value]);
  const [open, setOpen] = useState(0);
  const current = sections[Math.min(open, sections.length - 1)];

  return (
    <div className="border-y border-ink-200 bg-surface">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-ink-100 px-6 py-4">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-ink-900">{label}</div>
          <p
            className="mt-0.5 text-[13px]"
            style={warn ? { color: "var(--color-s3-text)" } : { color: "var(--color-ink-500)" }}
          >
            {hint}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-ink-500">
            {value.length.toLocaleString("en-US")} characters
          </span>
          {!readOnly &&
            (editing ? (
              <>
                <button
                  onClick={onCancel}
                  disabled={busy}
                  className="rounded-lg border border-ink-200 px-3 py-1.5 text-[13px] font-semibold text-ink-600 transition hover:bg-ink-50"
                >
                  Cancel
                </button>
                <button
                  onClick={onSave}
                  disabled={busy || !dirty}
                  className="rounded-lg bg-brand-600 px-3.5 py-1.5 text-[13px] font-semibold text-on-solid transition hover:bg-brand-700 disabled:bg-ink-300"
                >
                  {busy ? "Saving…" : "Save"}
                </button>
              </>
            ) : (
              <button
                onClick={onEdit}
                className="rounded-lg border border-ink-300 bg-surface px-3.5 py-1.5 text-[13px] font-semibold text-ink-700 transition hover:bg-ink-50"
              >
                Edit
              </button>
            ))}
        </div>
      </div>

      {editing ? (
        <div className="px-6 py-4">
          <p className="mb-2 text-[12px] text-ink-500">
            Markdown source. This is exactly what screening reads.
          </p>
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            rows={24}
            spellCheck={false}
            autoFocus
            className="w-full rounded-lg border border-ink-200 px-3 py-2 font-mono text-xs leading-relaxed"
          />
        </div>
      ) : value.trim() === "" ? (
        <p className="px-6 py-10 text-center text-[13px] text-ink-500">
          Empty. Press <b className="text-ink-600">Edit</b> to fill it in.
        </p>
      ) : (
        <div className="lg:flex">
          {sections.length > 1 && (
            <nav className="shrink-0 border-b border-ink-100 p-2.5 lg:w-[210px] lg:border-b-0 lg:border-r">
              <div className="flex gap-1.5 overflow-x-auto lg:flex-col lg:overflow-visible">
                {sections.map((sec, n) => (
                  <button
                    key={n}
                    onClick={() => setOpen(n)}
                    className={`whitespace-nowrap rounded-lg px-2.5 py-2 text-left text-[13px] font-semibold transition lg:whitespace-normal ${
                      n === open
                        ? "bg-brand-50 text-brand-700"
                        : "text-ink-500 hover:bg-ink-50 hover:text-ink-700"
                    }`}
                  >
                    {sec.title}
                  </button>
                ))}
              </div>
            </nav>
          )}
          <div className="min-w-0 flex-1 px-6 py-4">
            {sections.length > 1 && (
              <div className="mb-3 text-[14px] font-semibold text-ink-900">{current.title}</div>
            )}
            <Markdown text={sections.length > 1 ? current.body : value} />
          </div>
        </div>
      )}
    </div>
  );
}
