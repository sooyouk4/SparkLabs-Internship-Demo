"use client";

import { useState, useTransition } from "react";
import { saveTimeSavedRates } from "@/app/usage/claude/time-saved-actions";
import { computeTimeSaved, type TimeSavedCounts, type TimeSavedRates } from "@/lib/time-saved";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import HelpTip from "@/components/help-tip";

export default function TimeSavedCard({
  counts,
  month,
  initialRates,
}: {
  counts: TimeSavedCounts;
  month: string;
  initialRates: TimeSavedRates;
}) {
  const [rates, setRates] = useState<TimeSavedRates>(initialRates);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();

  const { lines, totalMinutes, totalHours } = computeTimeSaved(counts, rates);

  function setRate(key: keyof TimeSavedRates, raw: string) {
    setSaved(false);
    setRates((prev) => ({ ...prev, [key]: Math.max(0, Number(raw) || 0) }));
  }

  function handleSave() {
    setError(null);
    setSaved(false);
    startSaving(async () => {
      const res = await saveTimeSavedRates(rates);
      if (res.ok) setSaved(true);
      else setError(res.error);
    });
  }

  return (
    <Card>
      <h3 className="flex items-center gap-1 text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-strong)]">
        <span>Estimated time saved</span>
        <HelpTip text="Recorded activity — conversations, coding sessions, pull requests — multiplied by how long each task would otherwise have taken. Unlike the self-reported savings figure, this leaves activity counts as evidence. The per-task durations are deliberately conservative; adjust them to your own standards. Setting one to zero removes it from the calculation." />
      </h3>
      <p className="text-xs text-[var(--text-faint)] mt-1">
        {month} member analytics · activity count × time per task
      </p>

      <div className="mt-5 pt-5 border-t border-[var(--border)] overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[var(--text-faint)]">
              <th className="pb-2 text-[11px] font-medium uppercase tracking-[0.06em]">Activity</th>
              <th className="pb-2 text-[11px] font-medium uppercase tracking-[0.06em] text-right">Count</th>
              <th className="pb-2 text-[11px] font-medium uppercase tracking-[0.06em] text-right">Min per task</th>
              <th className="pb-2 text-[11px] font-medium uppercase tracking-[0.06em] text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const subtotal = l.count * l.minutes;
              const excluded = l.count === 0 || l.minutes === 0;
              return (
                <tr key={l.key} className="border-t border-[var(--border)]">
                  <td className={`py-2.5 whitespace-nowrap ${excluded ? "text-[var(--text-faint)]" : "text-[var(--text-strong)]"}`}>
                    {l.label}
                  </td>
                  <td className="py-2.5 text-right tabular-nums whitespace-nowrap text-[var(--text-muted)]">
                    {l.count.toLocaleString("en-US")}
                    {l.unit}
                  </td>
                  <td className="py-2.5 text-right">
                    <input
                      type="number"
                      min={0}
                      value={String(rates[l.rateKey])}
                      onChange={(e) => setRate(l.rateKey, e.target.value)}
                      aria-label={`Minutes per ${l.label}`}
                      className="w-20 rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1 text-sm text-right tabular-nums focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
                    />
                  </td>
                  <td
                    className={`py-2.5 text-right tabular-nums whitespace-nowrap ${
                      excluded ? "text-[var(--text-faint)]" : "font-medium text-[var(--text-strong)]"
                    }`}
                  >
                    {subtotal === 0 ? "-" : <>{subtotal.toLocaleString("en-US")} min</>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-5 pt-5 border-t border-[var(--border)] flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--text-faint)]">Time saved</div>
          <div className="text-[28px] leading-none font-semibold tracking-[-0.025em] tabular-nums mt-2 text-[var(--text-strong)]">
            {totalHours >= 1 ? (
              <>about {totalHours.toFixed(totalHours < 10 ? 1 : 0)} hrs</>
            ) : (
              <>{Math.round(totalMinutes)} min</>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {saved && <span className="text-xs text-emerald-600 dark:text-emerald-400">Saved</span>}
          <Button type="button" variant="secondary" size="sm" onClick={handleSave} disabled={isSaving}>
            {isSaving ? "Saving…" : "Save rates"}
          </Button>
        </div>
      </div>

      {error && <p className="text-sm text-red-500 mt-2">{error}</p>}
    </Card>
  );
}
