"use client";

import { useState, useTransition } from "react";
import { refreshExchangeRateNow, setManualExchangeRate } from "@/app/settings/actions";
import Button from "@/components/ui/Button";

export default function ExchangeRateCard({ current, manualValue }: { current: string; manualValue: string }) {
  const [manual, setManual] = useState(manualValue);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>) {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await action();
      if (res.ok) setMessage(res.message);
      else setError(res.error);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm tabular-nums">{current}</p>
      <p className="text-xs text-[var(--text-muted)]">
        A reference rate, used only where a division&apos;s spend has to be shown as a single approximate figure
        in won. It is never applied to spend totals, month-over-month comparisons or reconciliation, which
        stay in the currency actually billed. Leave it blank to refresh automatically each day; enter a
        value and that fixed rate takes precedence.
      </p>

      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
          Fixed rate (leave blank for automatic)
          <input
            type="number"
            min={0}
            step={10}
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="Automatic"
            className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1.5 text-sm w-40 tabular-nums focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
          />
        </label>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => run(() => setManualExchangeRate(manual))}
          disabled={isPending}
        >
          Save
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => run(refreshExchangeRateNow)}
          disabled={isPending}
        >
          {isPending ? "Working…" : "Refresh now"}
        </Button>
      </div>

      {message && <p className="text-xs text-emerald-600 dark:text-emerald-400">{message}</p>}
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}
