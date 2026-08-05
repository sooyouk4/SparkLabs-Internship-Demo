"use client";

import { useTransition } from "react";
import { updateTopupStatus } from "@/app/topup-requests/actions";
import Badge, { BadgeTone } from "@/components/ui/Badge";
import Button from "@/components/ui/Button";

export type TopupRow = {
  id: string;
  requesterName: string;
  teamName: string;
  reason: string;
  projectName: string | null;
  requestedAmount: number | null;
  requestedAt: string;
  status: "pending" | "approved" | "rejected";
};

const statusLabel: Record<TopupRow["status"], string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
};

const statusTone: Record<TopupRow["status"], BadgeTone> = {
  pending: "warning",
  approved: "success",
  rejected: "danger",
};

export default function TopupRequestList({
  rows,
  isAdmin,
}: {
  rows: TopupRow[];
  isAdmin: boolean;
}) {
  const [isPending, startTransition] = useTransition();

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[var(--surface-muted)] text-left text-black/45 dark:text-white/45">
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Requester</th>
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Division</th>
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Project</th>
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Reason</th>
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide text-right">Amount</th>
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Status</th>
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide text-right">Requested</th>
              {isAdmin && <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-muted)] transition-colors"
              >
                <td className="px-4 py-3.5 whitespace-nowrap font-medium">{r.requesterName}</td>
                <td className="px-4 py-3.5 whitespace-nowrap">{r.teamName}</td>
                <td className="px-4 py-3.5 whitespace-nowrap">{r.projectName ?? "-"}</td>
                <td className="px-4 py-3.5 text-[var(--text-muted)]">{r.reason}</td>
                <td className="px-4 py-3.5 text-right tabular-nums whitespace-nowrap">
                  {r.requestedAmount != null ? `$${r.requestedAmount.toFixed(2)}` : "-"}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <Badge tone={statusTone[r.status]}>{statusLabel[r.status]}</Badge>
                </td>
                <td className="px-4 py-3.5 text-right text-[var(--text-muted)] whitespace-nowrap">
                  {r.requestedAt.slice(0, 10)}
                </td>
                {isAdmin && (
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    {r.status === "pending" ? (
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={isPending}
                          onClick={() => startTransition(() => updateTopupStatus(r.id, "approved"))}
                        >
                          Approve
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={isPending}
                          onClick={() => startTransition(() => updateTopupStatus(r.id, "rejected"))}
                        >
                          Reject
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-[var(--text-faint)]">-</span>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={isAdmin ? 8 : 7} className="px-4 py-6 text-center text-[var(--text-faint)]">
                  No requests yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
