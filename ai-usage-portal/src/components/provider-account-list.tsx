"use client";

import { useState, useTransition } from "react";
import { deactivateProviderAccount, updateProviderAccount } from "@/app/settings/actions";
import ConfirmDialog from "@/components/confirm-dialog";
import Button from "@/components/ui/Button";
import { KIND_LABELS } from "@/lib/provider-account-kinds";

export type ProviderAccountRow = {
  id: string;
  provider: string;
  kind: string;
  label: string;
  createdBy: string;
  createdAt: string;
};

export default function ProviderAccountList({ rows }: { rows: ProviderAccountRow[] }) {
  const [isPending, startTransition] = useTransition();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editSecret, setEditSecret] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();

  function startEdit(row: ProviderAccountRow) {
    setEditingId(row.id);
    setEditLabel(row.label);
    setEditSecret("");
    setEditError(null);
  }

  function handleSave(id: string) {
    setEditError(null);
    startSaving(async () => {
      const result = await updateProviderAccount(id, editLabel, editSecret);
      if (result.ok) {
        setEditingId(null);
      } else {
        setEditError(result.error);
      }
    });
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] overflow-hidden">
      <ConfirmDialog
        open={pendingId !== null}
        title="Deactivate account"
        message="Deactivate this account? It will be excluded from future syncs."
        confirmLabel="Deactivate"
        danger
        onConfirm={() => {
          const id = pendingId;
          setPendingId(null);
          if (id) startTransition(() => deactivateProviderAccount(id));
        }}
        onCancel={() => setPendingId(null)}
      />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[var(--surface-muted)] text-left text-black/45 dark:text-white/45">
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Provider</th>
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Purpose</th>
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Label</th>
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Registered by · date</th>
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide text-right">Manage</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-muted)] transition-colors"
              >
                {editingId === r.id ? (
                  <td colSpan={5} className="px-4 py-3">
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                        Label
                        <input
                          value={editLabel}
                          onChange={(e) => setEditLabel(e.target.value)}
                          className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-2 py-1.5 text-sm w-48"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                        New key value (only if changing it)
                        <textarea
                          value={editSecret}
                          onChange={(e) => setEditSecret(e.target.value)}
                          rows={2}
                          spellCheck={false}
                          placeholder="Leave blank to keep the current value"
                          className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-2 py-1.5 text-sm font-mono w-64 resize-y"
                        />
                      </label>
                      <Button type="button" variant="primary" size="sm" onClick={() => handleSave(r.id)} disabled={isSaving}>
                        Save
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                        Cancel
                      </Button>
                      {editError && <p className="text-xs text-red-500 w-full">{editError}</p>}
                    </div>
                  </td>
                ) : (
                  <>
                    <td className="px-4 py-3.5 whitespace-nowrap font-medium">{r.provider}</td>
                    <td className="px-4 py-3.5 whitespace-nowrap">{KIND_LABELS[r.kind] ?? r.kind}</td>
                    <td className="px-4 py-3.5 whitespace-nowrap">{r.label}</td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-[var(--text-muted)]">
                      {r.createdBy} · {r.createdAt.slice(0, 10)}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => startEdit(r)}
                        className="mr-2"
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() => setPendingId(r.id)}
                        disabled={isPending}
                      >
                        Deactivate
                      </Button>
                    </td>
                  </>
                )}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-[var(--text-faint)]">
                  No accounts registered. Add one using the form above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
