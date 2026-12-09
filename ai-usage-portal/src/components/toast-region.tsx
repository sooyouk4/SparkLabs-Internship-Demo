"use client";

import { useCallback, useEffect, useState } from "react";

export type Toast = { id: number; message: string; tone?: "default" | "error" };

const EVENT = "portal:toast";
let nextId = 1;

/** Raise a toast from anywhere, without threading a context through the tree. */
export function toast(message: string, tone: Toast["tone"] = "default") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { id: nextId++, message, tone } }));
}

/**
 * The live region.
 *
 * It is mounted for the whole session rather than created with the first
 * toast, because a region added at the same moment as its text is usually not
 * announced. Errors use role="alert" so they interrupt; everything else is
 * role="status" and waits its turn.
 */
export default function ToastRegion() {
  const [items, setItems] = useState<(Toast & { leaving?: boolean })[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    window.setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 160);
  }, []);

  useEffect(() => {
    function onToast(e: Event) {
      const detail = (e as CustomEvent<Toast>).detail;
      setItems((prev) => [...prev, detail]);
      window.setTimeout(() => dismiss(detail.id), 4200);
    }
    window.addEventListener(EVENT, onToast);
    return () => window.removeEventListener(EVENT, onToast);
  }, [dismiss]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[150] flex flex-col items-center gap-2 pointer-events-none"
    >
      {items.map((t) => (
        <div
          key={t.id}
          role={t.tone === "error" ? "alert" : undefined}
          data-leaving={t.leaving ? "true" : "false"}
          onClick={() => dismiss(t.id)}
          className={`u-toast pointer-events-auto cursor-pointer rounded-lg border px-3 py-2 text-[13px] shadow-[var(--shadow-md)] ${
            t.tone === "error"
              ? "border-[var(--alarm)]/35 bg-[var(--alarm-soft)] text-[var(--alarm)]"
              : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-strong)]"
          }`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}
