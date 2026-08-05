"use client";

import Button from "@/components/ui/Button";

export type SubscriptionUsageEntry = {
  projectName: string;
  usedBy: string;
  purpose: string;
  usedAt: string;
};

export default function SubscriptionUsageViewerModal({
  open,
  subscriptionName,
  entries,
  onClose,
}: {
  open: boolean;
  subscriptionName: string;
  entries: SubscriptionUsageEntry[];
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative w-[460px] max-w-[90vw] max-h-[80vh] overflow-y-auto rounded-2xl bg-white dark:bg-neutral-900 border border-[var(--border)] shadow-2xl p-5 flex flex-col gap-3">
        <h3 className="text-sm font-semibold">Projects using {subscriptionName}</h3>
        <p className="text-xs text-[var(--text-muted)]">
          Recorded by project owners on their own project pages, as an indication of where this subscription is actually being used.
        </p>
        <div className="flex flex-col gap-2">
          {entries.map((e, i) => (
            <div key={i} className="rounded-lg border border-[var(--border)] p-2.5 text-xs">
              <div className="font-medium">{e.projectName}</div>
              <div className="text-[var(--text-muted)] mt-0.5">
                {e.usedBy} · {new Date(e.usedAt).toLocaleString("en-US")}
              </div>
              {e.purpose && <div className="mt-1 text-[var(--text-muted)]">— {e.purpose}</div>}
            </div>
          ))}
          {entries.length === 0 && (
            <p className="text-sm text-[var(--text-faint)]">No project has recorded using this subscription yet.</p>
          )}
        </div>
        <Button type="button" variant="ghost" size="sm" className="self-end" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}
