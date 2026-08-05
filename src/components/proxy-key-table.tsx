"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { revokeTeamProxyKey } from "@/app/api-keys/actions";
import ConfirmDialog from "@/components/confirm-dialog";
import CopyKeyModal, { type ProjectOption } from "@/components/copy-key-modal";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import SortableTh, { useTableSort, type SortValue } from "@/components/ui/SortableTh";

export type ProxyKeyRow = {
  id: string;
  teamId: string;
  teamName: string;
  projectId: string | null;
  projectName: string | null;
  maskedKey: string;
  fullKey: string | null;
  limitUsd: number | null;
  status: "active" | "revoked";
  createdBy: string;
  createdOn: string;
};

export default function ProxyKeyTable({
  rows,
  isAdmin,
  projectsByTeam,
  showTeamColumn = true,
  showSearch = false,
}: {
  rows: ProxyKeyRow[];
  isAdmin: boolean;
  projectsByTeam: Record<string, ProjectOption[]>;
  showTeamColumn?: boolean;
  showSearch?: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [pendingRevokeId, setPendingRevokeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copyTarget, setCopyTarget] = useState<ProxyKeyRow | null>(null);
  const [search, setSearch] = useState("");

  const filteredRows = useMemo(() => {
    if (!search.trim()) return rows;
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (r.projectName ?? "").toLowerCase().includes(q) ||
        r.teamName.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const valueOf = useCallback((r: ProxyKeyRow, key: string): SortValue => {
    switch (key) {
      case "teamName":
        return r.teamName;
      case "projectName":
        return r.projectName ?? null;
      case "limitUsd":
        return r.limitUsd;
      case "status":
        return r.status === "active" ? 1 : 0;
      case "createdOn":
        return r.createdOn;
      default:
        return null;
    }
  }, []);
  const { rows: visibleRows, sort, toggle } = useTableSort(filteredRows, valueOf, "createdOn");

  function confirmRevoke() {
    const id = pendingRevokeId;
    setPendingRevokeId(null);
    if (!id) return;
    startTransition(async () => {
      const result = await revokeTeamProxyKey(id);
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] overflow-hidden">
      <ConfirmDialog
        open={pendingRevokeId !== null}
        title="Revoke key"
        message="Revoke this key? The division will lose access immediately."
        confirmLabel="Revoke"
        danger
        onConfirm={confirmRevoke}
        onCancel={() => setPendingRevokeId(null)}
      />
      <ConfirmDialog
        open={error !== null}
        title="Error"
        message={error ?? ""}
        confirmLabel="OK"
        hideCancel
        onConfirm={() => setError(null)}
        onCancel={() => setError(null)}
      />
      {copyTarget?.fullKey && (
        <CopyKeyModal
          open
          apiKeyId={copyTarget.id}
          fullKey={copyTarget.fullKey}
          projects={projectsByTeam[copyTarget.teamId] ?? []}
          fixedProjectId={copyTarget.projectId}
          fixedProjectName={copyTarget.projectName}
          onClose={() => setCopyTarget(null)}
        />
      )}
      {showSearch && (
        <div className="p-3 border-b border-[var(--border)]">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by project name"
            className="w-full max-w-xs rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-1.5 text-sm"
          />
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[var(--surface-muted)] text-left text-black/45 dark:text-white/45">
              {showTeamColumn && (
                <SortableTh className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide" label="Division" sortKey="teamName" sort={sort} onSort={toggle} />
              )}
              <SortableTh className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide" label="Issued to" sortKey="projectName" sort={sort} onSort={toggle} />
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">Key (masked)</th>
              <SortableTh className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide" label="Monthly limit" sortKey="limitUsd" sort={sort} onSort={toggle} />
              <SortableTh className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide" label="Status" sortKey="status" sort={sort} onSort={toggle} />
              <SortableTh className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide" label="Issued by · date" sortKey="createdOn" sort={sort} onSort={toggle} />
              {isAdmin && <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide text-right">Manage</th>}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((r) => (
              <tr
                key={r.id}
                className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-muted)] transition-colors"
              >
                {showTeamColumn && (
                  <td className="px-4 py-3.5 whitespace-nowrap font-medium">{r.teamName}</td>
                )}
                <td className="px-4 py-3.5 whitespace-nowrap">
                  {r.projectName ? (
                    <span className="text-emerald-600 dark:text-emerald-400">{r.projectName}</span>
                  ) : (
                    <span className="text-[var(--text-faint)]">Division-wide</span>
                  )}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap font-mono text-xs text-[var(--text-muted)]">
                  <div className="flex items-center gap-2">
                    <span>{r.maskedKey}</span>
                    {r.fullKey && !isAdmin && (
                      <Button type="button" variant="secondary" size="sm" onClick={() => setCopyTarget(r)}>
                        Copy
                      </Button>
                    )}
                    {r.fullKey && isAdmin && (
                      <span className="text-[var(--text-faint)]">Copy from the &quot;API Keys&quot; menu</span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  {r.limitUsd != null ? `$${r.limitUsd.toLocaleString("en-US")}` : "No limit"}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <Badge tone={r.status === "active" ? "success" : "neutral"}>
                    {r.status === "active" ? "Active" : "Revoked"}
                  </Badge>
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap text-[var(--text-muted)]">
                  {r.createdBy} · {r.createdOn}
                </td>
                {isAdmin && (
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    {r.status === "active" && (
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() => setPendingRevokeId(r.id)}
                        disabled={isPending}
                      >
                        Revoke
                      </Button>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {filteredRows.length === 0 && (
              <tr>
                <td
                  colSpan={(showTeamColumn ? 6 : 5) + (isAdmin ? 1 : 0)}
                  className="px-4 py-6 text-center text-[var(--text-faint)]"
                >
                  {rows.length === 0 ? "No proxy keys issued yet." : "No results."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
