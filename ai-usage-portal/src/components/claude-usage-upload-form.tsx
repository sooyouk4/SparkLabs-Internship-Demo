"use client";

import { useRef, useState, useTransition } from "react";
import { parseClaudeUsageCsv, commitClaudeUsageCsv, type ClaudeUsagePreview } from "@/app/subscription-usage/upload/actions";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";

export default function ClaudeUsageUploadForm() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ClaudeUsagePreview | null>(null);
  const [rowsJson, setRowsJson] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ month: string; inserted: number } | null>(null);
  const [isParsing, startParsing] = useTransition();
  const [isSaving, startSaving] = useTransition();

  function handleParse() {
    const file = fileInputRef.current?.files?.[0];
    if (!file) {
      setError("Select a file.");
      return;
    }
    setError(null);
    setResult(null);
    setPreview(null);
    setRowsJson(null);

    const formData = new FormData();
    formData.set("file", file);

    startParsing(async () => {
      const res = await parseClaudeUsageCsv(formData);
      if (res.ok) {
        setPreview(res.preview);
        setRowsJson(res.rowsJson);
      } else {
        setError(res.error);
      }
    });
  }

  function handleSave() {
    if (!rowsJson) return;
    setError(null);
    startSaving(async () => {
      const res = await commitClaudeUsageCsv(rowsJson);
      if (res.ok) {
        setResult({ month: res.month, inserted: res.inserted });
        setPreview(null);
        setRowsJson(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      } else {
        setError(res.error);
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            className="text-sm text-[var(--text-muted)] file:mr-3 file:rounded-md file:border-0 file:bg-black/5 dark:file:bg-white/10 file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-black/10 dark:hover:file:bg-white/15"
          />
          <Button type="button" variant="primary" size="sm" onClick={handleParse} disabled={isParsing}>
            {isParsing ? "Analysing…" : "Analyse file"}
          </Button>
        </div>
        <p className="text-xs text-[var(--text-faint)] mt-2">
          Upload the CSV exactly as downloaded — there is no need to open or edit it.
        </p>
      </Card>

      {error && (
        <div className="rounded-2xl border border-[var(--alarm)]/35 bg-[var(--alarm-soft)] dark:bg-[var(--alarm-soft)] p-4 text-sm text-[var(--alarm)]">
          {error}
        </div>
      )}

      {result && (
        <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] dark:bg-[var(--accent-soft)] p-4 text-sm text-[var(--accent)]">
          {result.month} saved — {result.inserted} rows. You can see it under the subscription tabs on the Usage screens.
        </div>
      )}

      {preview && (
        <Card>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">
              {preview.month} preview — {preview.dateRange.from} to {preview.dateRange.to}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              {preview.totalTokens.toLocaleString("en-US")} tokens · {preview.rowCount} rows (date × model × agent) · models:{" "}
              {preview.models.join(", ")}
            </p>
            <p className="text-xs text-[var(--text-muted)]">Agents: {preview.agents.join(", ")}</p>
            <Button type="button" variant="primary" size="sm" className="self-start mt-2" onClick={handleSave} disabled={isSaving}>
              {isSaving ? "Saving…" : <>Save {preview.month} data</>}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
