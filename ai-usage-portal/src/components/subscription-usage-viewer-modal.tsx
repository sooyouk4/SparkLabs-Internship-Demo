"use client";

import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import { formatDateTime } from "@/lib/format-datetime";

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
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Projects using ${subscriptionName}`}
      widthClassName="w-[460px]"
    >
      <div className="flex flex-col gap-3">
        <h3 className="text-[15px]">Projects using {subscriptionName}</h3>
        <p className="text-xs text-[var(--text-muted)]">
          Recorded by project owners on their own project pages, as an indication of where this subscription is actually being used.
        </p>
        <div className="flex flex-col gap-2">
          {entries.map((e, i) => (
            <div key={i} className="rounded-lg border border-[var(--border)] p-2.5 text-xs">
              <div className="font-medium">{e.projectName}</div>
              <div className="text-[var(--text-muted)] mt-0.5">
                {e.usedBy} · {formatDateTime(e.usedAt)}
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
    </Modal>
  );
}
