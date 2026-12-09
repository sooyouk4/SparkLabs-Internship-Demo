"use client";

import { useState, useTransition } from "react";
import { confirmEmergencyKey } from "@/app/admin/approvals-actions";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import { formatDateTime } from "@/lib/format-datetime";

export type EmergencyKeyRow = {
  id: string;
  label: string;
  teamName: string;
  projectName: string | null;
  createdBy: string;
  emergencyReason: string;
  emergencyRequestedAt: string;
};

export default function EmergencyKeyCard({ row }: { row: EmergencyKeyRow }) {
  const [confirmed, setConfirmed] = useState(false);
  const [isPending, startTransition] = useTransition();

  if (confirmed) return null;

  return (
    <div className="rounded-2xl border border-[var(--alarm)]/35 bg-[var(--alarm-soft)] p-4">
      <div className="flex items-center gap-2 flex-wrap">
        <Badge kind="signal">Emergency issue</Badge>
        <span className="font-medium text-sm">{row.label}</span>
        <span className="text-xs text-[var(--text-faint)]">
          {row.teamName}
          {row.projectName && ` · ${row.projectName}`}
        </span>
      </div>
      <p className="text-xs text-[var(--text-muted)] mt-1">
        Requested by {row.createdBy} · {formatDateTime(row.emergencyRequestedAt)}
      </p>
      <p className="text-sm text-[var(--text-muted)] mt-1">Reason: {row.emergencyReason}</p>
      <Button
        type="button"
        variant="primary"
        size="sm"
        className="mt-2"
        onClick={() =>
          startTransition(async () => {
            await confirmEmergencyKey(row.id);
            setConfirmed(true);
          })
        }
        disabled={isPending}
      >
        Mark as reviewed
      </Button>
    </div>
  );
}
