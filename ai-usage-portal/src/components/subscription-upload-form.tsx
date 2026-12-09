"use client";

import { useRef, useState, useTransition } from "react";
import {
  parseSubscriptionExcel,
  commitSubscriptionUpload,
  type DraftSubscriptionRow,
} from "@/app/subscriptions/upload/actions";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Card from "@/components/ui/Card";

export type TeamOption = { id: string; name: string };

export default function SubscriptionUploadForm({ teams }: { teams: TeamOption[] }) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<DraftSubscriptionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ created: number; updated: number } | null>(null);
  const [filterStats, setFilterStats] = useState<{ totalRows: number; candidateRows: number } | null>(null);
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
    setFilterStats(null);
    setFileName(file.name);

    const formData = new FormData();
    formData.set("file", file);

    startParsing(async () => {
      const res = await parseSubscriptionExcel(formData);
      if (res.ok) {
        setRows(res.rows);
        setFilterStats({ totalRows: res.totalRows, candidateRows: res.candidateRows });
      } else {
        setError(res.error);
        setRows(null);
      }
    });
  }

  function updateRow(index: number, patch: Partial<DraftSubscriptionRow>) {
    setRows((prev) => (prev ? prev.map((r, i) => (i === index ? { ...r, ...patch } : r)) : prev));
  }

  function removeRow(index: number) {
    setRows((prev) => (prev ? prev.filter((_, i) => i !== index) : prev));
  }

  function handleSave() {
    if (!rows) return;
    setError(null);
    startSaving(async () => {
      const res = await commitSubscriptionUpload(rows);
      if (res.ok) {
        setResult({ created: res.created, updated: res.updated });
        setRows(null);
        setFileName(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      } else {
        setError(res.error);
      }
    });
  }

  const missingTeamCount = rows?.filter((r) => !r.teamId).length ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="text-sm text-[var(--text-muted)] file:mr-3 file:rounded-md file:border-0 file:bg-black/5 dark:file:bg-white/10 file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-black/10 dark:hover:file:bg-white/15"
          />
          <Button type="button" variant="primary" size="sm" onClick={handleParse} disabled={isParsing}>
            {isParsing ? "Analysing…" : "Upload and classify"}
          </Button>
        </div>
        <p className="text-xs text-[var(--text-faint)] mt-2">
          Upload a spreadsheet (.xlsx or .csv) exported from your corporate card statement. The service name,
          category, division and amount are worked out automatically and shown as a preview below, which you
          can review and correct before saving.
        </p>
      </Card>

      {error && (
        <div className="rounded-2xl border border-[var(--alarm)]/35 bg-[var(--alarm-soft)] dark:bg-[var(--alarm-soft)] p-4 text-sm text-[var(--alarm)]">
          {error}
        </div>
      )}

      {result && (
        <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] dark:bg-[var(--accent-soft)] p-4 text-sm text-[var(--accent)]">
          Saved — {result.created} added, {result.updated} updated
        </div>
      )}

      {rows && rows.length > 0 && (
        <Card padded={false}>
          <div className="flex items-center justify-between gap-3 p-4 border-b border-[var(--border)]">
            <div className="text-sm font-medium">
              {fileName} preview — {rows.length} rows
              {filterStats && (
                <span className="ml-2 font-normal text-xs text-[var(--text-faint)]">
                  (classified and grouped from {filterStats.candidateRows} AI-related candidates out of {filterStats.totalRows} rows)
                </span>
              )}
              {missingTeamCount > 0 && (
                <span className="ml-2">
                  <Badge kind="signal">{missingTeamCount} without a division</Badge>
                </span>
              )}
            </div>
            <Button type="button" variant="primary" size="sm" onClick={handleSave} disabled={isSaving}>
              {isSaving ? "Saving…" : "Save all"}
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[var(--surface-muted)] text-left text-black/45 dark:text-white/45">
                  <th className="px-4 py-2.5 font-medium">Service</th>
                  <th className="px-4 py-2.5 font-medium">Category</th>
                  <th className="px-4 py-2.5 font-medium">Division</th>
                  <th className="px-4 py-2.5 font-medium text-right">Monthly cost (KRW)</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="w-10"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr
                    key={`${row.name}-${i}`}
                    className="border-b border-[var(--border)] last:border-0"
                  >
                    <td className="px-4 py-2">
                      <input
                        value={row.name}
                        onChange={(e) => updateRow(i, { name: e.target.value })}
                        className="w-full min-w-[140px] rounded-md border border-[var(--border-strong)] bg-transparent px-2 py-1 text-sm focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
                      />
                    </td>
                    <td className="px-4 py-2">
                      <input
                        value={row.category ?? ""}
                        onChange={(e) => updateRow(i, { category: e.target.value || null })}
                        className="w-full min-w-[110px] rounded-md border border-[var(--border-strong)] bg-transparent px-2 py-1 text-sm focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
                      />
                    </td>
                    <td className="px-4 py-2">
                      <select
                        value={row.teamId ?? ""}
                        onChange={(e) => {
                          const teamId = e.target.value || null;
                          const teamName = teams.find((t) => t.id === teamId)?.name ?? null;
                          updateRow(i, { teamId, teamName });
                        }}
                        className={`w-full min-w-[140px] rounded-md border bg-transparent px-2 py-1 text-sm focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] ${
 row.teamId ? "border-[var(--border-strong)]" : "border-[var(--border-strong)]"
                        }`}
                      >
                        <option value="">Select a division</option>
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <input
                        type="number"
                        value={row.monthlyCostKrw}
                        onChange={(e) => updateRow(i, { monthlyCostKrw: Number(e.target.value) || 0 })}
                        className="w-28 text-right rounded-md border border-[var(--border-strong)] bg-transparent px-2 py-1 text-sm tabular-nums focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
                      />
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <Badge>
                        {row.existingId ? "Renewal" : "New"}
                      </Badge>
                    </td>
                    <td className="px-2 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => removeRow(i)}
                        className="u-no-press inline-flex items-center justify-center text-[var(--text-faint)] hover:text-[var(--alarm)]"
                        aria-label="Exclude this row"
                      >
                        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
