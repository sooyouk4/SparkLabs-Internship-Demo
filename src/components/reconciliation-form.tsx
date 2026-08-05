"use client";

import { useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { confirmReconciliation } from "@/app/reports/reconciliation-actions";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";

export type ReconciliationRow = {
  id: string;
  periodLabel: string;
  trackedTotalKrw: number;
  actualTotalKrw: number;
  diffKrw: number;
  note: string | null;
  confirmedBy: string | null;
  createdAt: string;
};

function formatKrw(n: number) {
  return `₩${Math.round(n).toLocaleString("en-US")}`;
}

export default function ReconciliationForm({
  periodLabel,
  trackedTotalKrw,
  usageUsdNote,
  history,
}: {
  periodLabel: string;
  trackedTotalKrw: number;
  usageUsdNote: ReactNode;
  history: ReconciliationRow[];
}) {
  const actualRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const [actualValue, setActualValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isPending, startTransition] = useTransition();

  const alreadyDoneThisMonth = history.some((h) => h.periodLabel === periodLabel);

  const diff = useMemo(() => {
    const actual = Number(actualValue);
    if (!actualValue || !Number.isFinite(actual)) return null;
    return actual - trackedTotalKrw;
  }, [actualValue, trackedTotalKrw]);

  function handleSubmit() {
    setError(null);
    setSuccess(false);
    const actual = Number(actualRef.current?.value ?? "");
    const note = noteRef.current?.value ?? "";

    startTransition(async () => {
      const res = await confirmReconciliation(periodLabel, trackedTotalKrw, actual, note);
      if (res.ok) {
        setSuccess(true);
        setActualValue("");
        if (actualRef.current) actualRef.current.value = "";
        if (noteRef.current) noteRef.current.value = "";
      } else {
        setError(res.error);
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-medium">Reconciliation for {periodLabel}</h2>
          {alreadyDoneThisMonth && (
            <span className="text-xs text-emerald-600 dark:text-emerald-400">Reconciled for this month</span>
          )}
        </div>
        <p className="text-xs text-[var(--text-faint)] mb-3">
          A monthly check comparing the won subscription total the portal has aggregated against the actual
          card or invoice statement. API spend is billed in dollars, and its won equivalent moves with the
          exchange rate and billing date, so it is excluded from the comparison and shown below in dollars
          for reference only.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
            Portal subscription total (KRW, automatic)
            <div className="text-lg font-semibold tabular-nums">{formatKrw(trackedTotalKrw)}</div>
            <span className="text-[11px] text-[var(--text-faint)]">{usageUsdNote}</span>
          </div>
          <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
            Actual statement total
            <input
              ref={actualRef}
              type="number"
              value={actualValue}
              onChange={(e) => setActualValue(e.target.value)}
              placeholder="e.g. 6500000"
              className="rounded-lg border border-[var(--border-strong)] bg-transparent px-3 py-1.5 text-sm w-48 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
            />
          </label>
          {diff !== null && (
            <div className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
              Difference
              <div
                className={`text-lg font-semibold ${
                  Math.abs(diff) < 1 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                }`}
              >
                {diff >= 0 ? "+" : ""}
                {formatKrw(diff)}
              </div>
            </div>
          )}
        </div>
        <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)] mt-3">
          Note (optional — for example, why the figures differ)
          <textarea
            ref={noteRef}
            rows={2}
            placeholder="e.g. One subscription has not been billed yet"
            className="rounded-lg border border-[var(--border-strong)] bg-transparent px-3 py-1.5 text-sm focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
          />
        </label>
        <div className="mt-3">
          <Button type="button" variant="primary" size="sm" onClick={handleSubmit} disabled={isPending}>
            {isPending ? "Saving…" : "Reconciliation record"}
          </Button>
        </div>
        {error && <p className="text-xs text-red-500 mt-2">{error}</p>}
        {success && (
          <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-2">Recorded — it appears in the history below.</p>
        )}
      </Card>

      {history.length > 0 && (
        <Card padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[var(--surface-muted)] text-left text-black/45 dark:text-white/45">
                  <th className="px-4 py-2.5 font-medium">Period</th>
                  <th className="px-4 py-2.5 font-medium text-right">Portal total (subscriptions)</th>
                  <th className="px-4 py-2.5 font-medium text-right">Actual total</th>
                  <th className="px-4 py-2.5 font-medium text-right">Difference</th>
                  <th className="px-4 py-2.5 font-medium">Confirmed by</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-b border-[var(--border)] last:border-0">
                    <td className="px-4 py-2.5 whitespace-nowrap font-medium">{h.periodLabel}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                      {formatKrw(h.trackedTotalKrw)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                      {formatKrw(h.actualTotalKrw)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right tabular-nums whitespace-nowrap ${
                        Math.abs(h.diffKrw) < 1
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {h.diffKrw >= 0 ? "+" : ""}
                      {formatKrw(h.diffKrw)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-[var(--text-muted)]">
                      {h.confirmedBy ?? "-"}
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
