"use client";

import { useEffect, useState } from "react";
import type { AuditRow } from "@/lib/types";

/**
 * What happened to this tender, and when.
 *
 * The decision on its own does not survive contact with time. Six months later
 * the useful question is "why did we skip this", and the answer is in the
 * sequence — who changed it, what the screener had flagged, whether anyone
 * overrode it and on what grounds.
 *
 * Loaded on demand, because most rows are never opened.
 */
export default function AuditTrail({ noticeId }: { noticeId: string }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<AuditRow[] | null>(null);

  useEffect(() => {
    if (!open || rows !== null) return;
    let alive = true;
    fetch(`/api/audit?noticeId=${encodeURIComponent(noticeId)}`)
      .then((r) => r.json())
      .then((d: { entries?: AuditRow[] }) => alive && setRows(d.entries ?? []))
      .catch(() => alive && setRows([]));
    return () => {
      alive = false;
    };
  }, [open, rows, noticeId]);

  return (
    <div>
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-400 transition hover:text-ink-700"
      >
        History
        <span className="text-[9px] normal-case">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className="animate-reveal overflow-hidden rounded-[10px] border border-ink-200 bg-white">
          {rows === null ? (
            <p className="px-3.5 py-3 text-[12px] text-ink-400">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="px-3.5 py-3 text-[12px] text-ink-400">
              Nothing recorded yet. Decisions, overrides, uploads and hand-offs appear here.
            </p>
          ) : (
            <ol className="divide-y divide-ink-100">
              {rows.map((r) => (
                <li key={r.id} className="flex gap-3 px-3.5 py-2.5">
                  <span className="tnum w-[86px] shrink-0 text-[11.5px] text-ink-400">
                    {new Date(r.at).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-semibold text-ink-800">
                      {r.action}
                      <span className="ml-1.5 font-normal text-ink-400">{r.actor}</span>
                    </span>
                    <span className="prose-body block text-[12px] text-ink-600">{r.detail}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
