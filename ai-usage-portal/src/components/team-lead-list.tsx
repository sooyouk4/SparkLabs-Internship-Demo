"use client";

import { useRef, useState, useTransition } from "react";
import { addTeamLead, removeTeamLead } from "@/app/settings/team-leads-actions";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import ConfirmDialog from "@/components/confirm-dialog";

export type TeamLeadRow = { id: string; teamId: string; teamName: string; email: string };
export type TeamOption = { id: string; name: string };

export default function TeamLeadList({ rows, teams }: { rows: TeamLeadRow[]; teams: TeamOption[] }) {
  const emailRef = useRef<HTMLInputElement>(null);
  const teamRef = useRef<HTMLSelectElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [isAdding, startAdding] = useTransition();
  const [isRemoving, startRemoving] = useTransition();

  function handleAdd() {
    const teamId = teamRef.current?.value ?? "";
    const email = emailRef.current?.value ?? "";
    setError(null);
    startAdding(async () => {
      const res = await addTeamLead(teamId, email);
      if (res.ok) {
        if (emailRef.current) emailRef.current.value = "";
      } else {
        setError(res.error);
      }
    });
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] overflow-hidden">
      <ConfirmDialog
        open={pendingId !== null}
        title="Remove division lead access"
        message="Remove this person's division lead access?"
        confirmLabel="Remove"
        danger
        onConfirm={() => {
          const id = pendingId;
          setPendingId(null);
          if (id) startRemoving(async () => { await removeTeamLead(id); });
        }}
        onCancel={() => setPendingId(null)}
      />
      <div className="flex flex-wrap items-end gap-2 p-4 border-b border-[var(--border)]">
        <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
          Division
          <select
            ref={teamRef}
            defaultValue=""
            className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1.5 text-sm w-48 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
          >
            <option value="" disabled>
              Select a division
            </option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
          Email
          <input
            ref={emailRef}
            type="email"
            placeholder="name@example.test"
            className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1.5 text-sm w-56 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
          />
        </label>
        <Button type="button" variant="primary" size="sm" onClick={handleAdd} disabled={isAdding}>
          {isAdding ? "Adding…" : "Add division lead"}
        </Button>
        {error && <p className="text-xs text-red-500 w-full">{error}</p>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[var(--surface-muted)] text-left text-black/45 dark:text-white/45">
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Division</th>
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Email</th>
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide text-right">Manage</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-muted)] transition-colors"
              >
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <Badge>{r.teamName}</Badge>
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">{r.email}</td>
                <td className="px-4 py-3.5 text-right whitespace-nowrap">
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => setPendingId(r.id)}
                    disabled={isRemoving}
                  >
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-6 text-center text-[var(--text-faint)]">
                  No division leads registered. Add one above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
