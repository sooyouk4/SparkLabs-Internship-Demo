"use client";

import { useEffect, useRef, useState } from "react";
import type { AttachmentRow, DashboardRow } from "@/lib/types";

/**
 * The document workspace for one tender.
 *
 * Three of the six criteria — on-site obligation, headcount, cost share — come
 * only from these files, so a reviewer has to be able to see what was read and
 * what was not. Every row states where its text came from, because the three
 * cases are not equivalent:
 *
 *   Parsed locally   a generated file put through the real extractor for its
 *                    format. The text below is what came out.
 *   Simulated        the format cannot be generated here, so the text was
 *                    written by hand. Findings from it are illustrative.
 *   Your upload      a file you added, parsed by the same extractor. Nothing
 *                    leaves the machine.
 *
 * Uploading re-screens the tender, so the effect on the score is visible.
 */

const ORIGIN_LABEL: Record<string, { label: string; hint: string; tone: "ok" | "warn" | "info" }> = {
  seeded: {
    label: "Parsed locally",
    hint: "Generated fixture, put through the real extractor for this format",
    tone: "ok",
  },
  simulated: {
    label: "Simulated extraction",
    hint: "This format cannot be generated in the demo — the text was written by hand, not parsed",
    tone: "warn",
  },
  uploaded: {
    label: "Your upload",
    hint: "Parsed locally by the same extractor. The file never leaves this machine",
    tone: "info",
  },
};

type UploadState =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "error"; message: string }
  | {
      kind: "done";
      name: string;
      parsed: boolean;
      note: string;
      preview: string;
      characters: number;
    };

export default function DocumentPanel({
  row,
  bare = false,
}: {
  row: DashboardRow;
  /** Inside a disclosure that already names it, the panel drops its own heading. */
  bare?: boolean;
}) {
  const [docs, setDocs] = useState<AttachmentRow[] | null>(null);
  const [openDoc, setOpenDoc] = useState<string | null>(null);
  const [upload, setUpload] = useState<UploadState>({ kind: "idle" });
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/attachments?noticeId=${encodeURIComponent(row.id)}`)
      .then((r) => r.json())
      .then((d: { attachments?: AttachmentRow[] }) => {
        if (alive) setDocs(d.attachments ?? []);
      })
      .catch(() => alive && setDocs([]));
    return () => {
      alive = false;
    };
  }, [row.id]);

  async function send(file: File) {
    setUpload({ kind: "busy" });
    const form = new FormData();
    form.set("noticeId", row.id);
    form.set("file", file);
    try {
      const res = await fetch("/api/attachments", { method: "POST", body: form });
      const d = await res.json();
      if (!res.ok) {
        setUpload({ kind: "error", message: d.error ?? "Could not read that file" });
        return;
      }
      setUpload({
        kind: "done",
        name: d.name,
        parsed: d.parsed,
        note: d.note,
        preview: d.preview,
        characters: d.characters,
      });
      const listed = await (
        await fetch(`/api/attachments?noticeId=${encodeURIComponent(row.id)}`)
      ).json();
      setDocs(listed.attachments ?? []);
    } catch (e) {
      setUpload({ kind: "error", message: (e as Error).message });
    }
  }

  const parsedCount = (docs ?? []).filter((d) => d.parsed).length;

  return (
    <div>
      {!bare && (
      <h4 className="mb-2 flex flex-wrap items-center gap-2 text-[12px] font-medium text-ink-500">
        Documents
        {docs && (
          <span className="normal-case tracking-normal text-ink-500">
            {docs.length === 0
              ? "none attached"
              : `${parsedCount} of ${docs.length} readable`}
          </span>
        )}
      </h4>
      )}

      <div className="overflow-hidden rounded-lg border border-ink-200 bg-surface">
        {docs === null ? (
          <p className="px-3.5 py-3 text-[12px] text-ink-500">Loading…</p>
        ) : docs.length === 0 ? (
          <p className="px-3.5 py-3 text-[12px] text-ink-500">
            No documents attached — screened on the tender record alone.
          </p>
        ) : (
          <ul className="divide-y divide-ink-100">
            {docs.map((doc) => {
              const origin = ORIGIN_LABEL[doc.origin] ?? ORIGIN_LABEL.seeded;
              const isOpen = openDoc === doc.name;
              return (
                <li key={doc.name}>
                  <div className="flex flex-wrap items-start gap-2 px-3.5 py-2.5">
                    <span
                      aria-hidden
                      className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ background: doc.parsed ? "var(--color-s5)" : "var(--color-danger)" }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-ink-800">
                        {doc.name}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          title={origin.hint}
                          className="rounded px-1.5 py-0.5 text-[12px] font-medium"
                          style={
                            origin.tone === "ok"
                              ? { background: "var(--color-s5-tint)", color: "var(--color-s5-text)" }
                              : origin.tone === "warn"
                                ? { background: "var(--color-s3-tint)", color: "var(--color-s3-text)" }
                                : { background: "var(--color-brand-50)", color: "var(--color-brand-700)" }
                          }
                        >
                          {origin.label}
                        </span>
                        <span className="text-[12px] text-ink-500">
                          {doc.ext || "file"}
                        </span>
                        {doc.bytes > 0 && (
                          <span className="tnum text-[12px] text-ink-500">
                            {Math.max(1, Math.round(doc.bytes / 1024))} KB
                          </span>
                        )}
                        {!doc.parsed && (
                          <span className="text-[12px] font-semibold text-[var(--color-danger-text)]">
                            not readable
                          </span>
                        )}
                      </span>
                      {doc.note && (
                        <span className="prose-body mt-1 block text-[12px] text-ink-500">
                          {doc.note}
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 gap-1.5">
                      <button
                        onClick={() => setOpenDoc(isOpen ? null : doc.name)}
                        className="rounded-lg border border-ink-200 px-2 py-1 text-[12px] font-semibold text-ink-600 transition hover:border-ink-300 hover:bg-ink-50"
                      >
                        {isOpen ? "Hide text" : "Extracted text"}
                      </button>
                      {doc.origin !== "simulated" && (
                        <a
                          href={doc.url}
                          className="rounded-lg border border-ink-200 px-2 py-1 text-[12px] font-semibold text-ink-600 transition hover:border-ink-300 hover:bg-ink-50"
                          title="Download the file the extractor read"
                        >
                          Download
                        </a>
                      )}
                    </span>
                  </div>
                  {isOpen && (
                    <pre className="thin-scroll animate-reveal max-h-64 overflow-auto border-t border-ink-100 bg-ink-50 px-3.5 py-3 text-[12px] leading-relaxed text-ink-700">
                      {doc.text?.trim() || "(nothing was extracted from this document)"}
                    </pre>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {/* ── Try it with a document of your own ── */}
        <div className="border-t border-ink-100 bg-ink-50 px-3.5 py-3">
          <p className="text-[12px] font-semibold text-ink-700">Attach your own document</p>
          <p className="prose-body mt-0.5 text-[12px] text-ink-500">
            PDF, DOCX, HWPX, HWP, XLSX, ODT, ZIP, TXT or CSV. It is parsed here, on this machine,
            by the same extractor — then the tender is screened again.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              ref={fileInput}
              type="file"
              accept=".pdf,.docx,.hwpx,.hwp,.xlsx,.xlsm,.odt,.ods,.zip,.txt,.csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void send(f);
              }}
              className="block max-w-full text-[12px] text-ink-600 file:mr-3 file:rounded-lg file:border-0 file:bg-ink-200 file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-ink-700"
            />
            {upload.kind === "busy" && (
              <span className="text-[12px] font-semibold text-ink-500">Parsing…</span>
            )}
          </div>

          {upload.kind === "error" && (
            <p className="mt-2 text-[12px] font-semibold text-[var(--color-danger-text)]">
              {upload.message}
            </p>
          )}

          {upload.kind === "done" && (
            <div className="animate-reveal mt-2 rounded-lg border border-ink-200 bg-surface px-3 py-2.5">
              <p className="text-[12px] font-semibold text-ink-800">
                {upload.name} —{" "}
                {upload.parsed ? (
                  <span className="text-[var(--color-s5-text)]">
                    parsed, {upload.characters.toLocaleString("en-US")} characters
                  </span>
                ) : (
                  <span className="text-[var(--color-danger-text)]">nothing extractable</span>
                )}
              </p>
              {upload.note && (
                <p className="prose-body mt-1 text-[12px] text-ink-500">{upload.note}</p>
              )}
              {upload.preview && (
                <pre className="thin-scroll mt-2 max-h-48 overflow-auto rounded bg-ink-50 px-2.5 py-2 text-[12px] leading-relaxed text-ink-700">
                  {upload.preview}
                </pre>
              )}
              <p className="mt-2 text-[12px] text-ink-500">
                The tender has been screened again. Refresh the list to see the new score.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
