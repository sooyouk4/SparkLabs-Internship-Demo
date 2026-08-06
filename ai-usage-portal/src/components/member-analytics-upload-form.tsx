"use client";

import { useRef, useState, useTransition } from "react";
import {
  parseMemberAnalyticsCsv,
  commitMemberAnalyticsCsv,
  type MemberAnalyticsPreview,
} from "@/app/subscription-usage/upload/member-analytics-actions";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";

export default function MemberAnalyticsUploadForm() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<MemberAnalyticsPreview | null>(null);
  const [previewJson, setPreviewJson] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ month: string; seatCount: number } | null>(null);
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
    setPreviewJson(null);

    const formData = new FormData();
    formData.set("file", file);

    startParsing(async () => {
      const res = await parseMemberAnalyticsCsv(formData);
      if (res.ok) {
        setPreview(res.preview);
        setPreviewJson(res.previewJson);
      } else {
        setError(res.error);
      }
    });
  }

  function handleSave() {
    if (!previewJson) return;
    setError(null);
    startSaving(async () => {
      const res = await commitMemberAnalyticsCsv(previewJson);
      if (res.ok) {
        setResult({ month: res.month, seatCount: res.seatCount });
        setPreview(null);
        setPreviewJson(null);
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
            className="text-sm text-[var(--text-muted)] file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--surface-muted)] file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-[var(--border)]"
          />
          <Button type="button" variant="secondary" size="sm" onClick={handleParse} disabled={isParsing}>
            {isParsing ? "Analysing…" : "Analyse file"}
          </Button>
        </div>
        <p className="text-xs text-[var(--text-faint)] mt-2 leading-relaxed">
          Upload the CSV exactly as downloaded. Re-uploading the same month overwrites it.
        </p>
      </Card>

      {error && (
        <Card tone="danger">
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        </Card>
      )}

      {result && (
        <Card tone="success">
          <p className="text-sm text-emerald-700 dark:text-emerald-400">
            {result.month} saved — {result.seatCount} members. You can see it on the Claude usage screen.
          </p>
        </Card>
      )}

      {preview && (
        <Card>
          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium">
              {preview.month} preview
              {preview.dateRange && (
                <span className="font-normal text-[var(--text-faint)]">
                  {" "}
                  · {preview.dateRange.from} to {preview.dateRange.to}
                </span>
              )}
            </p>
            <div className="flex flex-wrap gap-6 text-sm">
              <span>
                Seats <span className="font-semibold tabular-nums">{preview.seatCount}</span>
              </span>
              <span>
                Active <span className="font-semibold tabular-nums">{preview.activeCount}</span>
              </span>
              <span className={preview.idleCount > 0 ? "text-amber-600 dark:text-amber-400" : ""}>
                Idle <span className="font-semibold tabular-nums">{preview.idleCount}</span>
              </span>
              <span>
                Estimated spend{" "}
                <span className="font-semibold tabular-nums">${preview.totalSpendUsd.toFixed(2)}</span>
              </span>
            </div>
            <Button type="button" variant="primary" size="sm" className="self-start" onClick={handleSave} disabled={isSaving}>
              {isSaving ? "Saving…" : <>Save {preview.month} data</>}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
