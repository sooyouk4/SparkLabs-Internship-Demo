"use client";

import { useCallback, useTransition } from "react";
import { toggleTeamBlock, requestTeamReason } from "@/app/admin/actions";
import HelpTip from "@/components/help-tip";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import SortableTh, { useTableSort, type SortValue } from "@/components/ui/SortableTh";

export type AdminTeamRow = {
  id: string;
  name: string;
  totalKrw: number;
  agentCount: number;
  projectCount: number;
  estimatedSavingsKrw: number;
  lastActivity: string;
  blocked: boolean;
  reasonRequestedAt: string | null;
};

function formatKrw(n: number) {
  return `₩${n.toLocaleString("en-US")}`;
}

export default function AdminTeamTable({ teams }: { teams: AdminTeamRow[] }) {
  const [isPending, startTransition] = useTransition();

  const valueOf = useCallback((t: AdminTeamRow, key: string): SortValue => {
    switch (key) {
      case "name":
        return t.name;
      case "totalKrw":
        return t.totalKrw;
      case "agentCount":
        return t.agentCount;
      case "projectCount":
        return t.projectCount;
      case "estimatedSavingsKrw":
        return t.estimatedSavingsKrw;
      case "lastActivity":
        return t.lastActivity === "-" ? null : t.lastActivity;
      case "blocked":
        return t.blocked ? 1 : 0;
      default:
        return null;
    }
  }, []);
  const { rows: sortedTeams, sort, toggle } = useTableSort(teams, valueOf, "totalKrw");

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[var(--surface-muted)] text-left text-black/45 dark:text-white/45">
              <SortableTh className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide" label="Division" sortKey="name" sort={sort} onSort={toggle} />
              <SortableTh
                className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide text-right"
                label="Cumulative payments"
                sortKey="totalKrw"
                sort={sort}
                onSort={toggle}
                align="right"
              >
                <HelpTip text="Cumulative corporate card spend for this division, in won. Separate from API usage." />
              </SortableTh>
              <SortableTh
                className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide text-right"
                label="Agents"
                sortKey="agentCount"
                sort={sort}
                onSort={toggle}
                align="right"
              >
                <HelpTip text="Number of AI agents — chatbots, automations and the like — registered for this division by an administrator." />
              </SortableTh>
              <SortableTh
                className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide text-right"
                label="Project"
                sortKey="projectCount"
                sort={sort}
                onSort={toggle}
                align="right"
              >
                <HelpTip text="Number of AI projects this division has registered on the Projects page." />
              </SortableTh>
              <SortableTh
                className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide text-right"
                label="Estimated savings"
                sortKey="estimatedSavingsKrw"
                sort={sort}
                onSort={toggle}
                align="right"
              >
                <HelpTip text="Total of the monthly savings estimates entered per project by the division itself, in won. Self-reported rather than calculated." />
              </SortableTh>
              <SortableTh className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide" label="Most recent billing month" sortKey="lastActivity" sort={sort} onSort={toggle} />
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">
                Status
                <HelpTip text="While marked 'Blocked', the division is shown as restricted until it is unblocked below. Actual API access is stopped by revoking the proxy key." />
              </th>
              <th className="px-4 py-3.5 text-[11px] font-semibold uppercase tracking-wide">
                Actions
                <HelpTip text="Block marks the division's status as blocked. Request explanation records that the division has been asked to account for an increase in usage." />
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedTeams.map((t) => (
              <tr
                key={t.id}
                className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-muted)] transition-colors"
              >
                <td className="px-4 py-3.5 whitespace-nowrap font-medium">{t.name}</td>
                <td className="px-4 py-3.5 text-right tabular-nums whitespace-nowrap">
                  {formatKrw(t.totalKrw)}
                </td>
                <td className="px-4 py-3.5 text-right tabular-nums">{t.agentCount}</td>
                <td className="px-4 py-3.5 text-right tabular-nums">{t.projectCount}</td>
                <td className="px-4 py-3.5 text-right tabular-nums whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                  {t.estimatedSavingsKrw > 0 ? formatKrw(t.estimatedSavingsKrw) : "-"}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap text-[var(--text-muted)]">
                  {t.lastActivity}
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <div className="flex flex-col gap-1">
                    <Badge tone={t.blocked ? "danger" : "success"}>
                      {t.blocked ? "Blocked" : "Normal"}
                    </Badge>
                    {t.reasonRequestedAt && (
                      <span className="text-xs text-[var(--text-faint)]">
                        Explanation requested · {t.reasonRequestedAt.slice(0, 10)}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant={t.blocked ? "secondary" : "danger"}
                      size="sm"
                      disabled={isPending}
                      onClick={() => startTransition(() => toggleTeamBlock(t.id, !t.blocked))}
                    >
                      {t.blocked ? "Unblock" : "Block"}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={isPending || Boolean(t.reasonRequestedAt)}
                      onClick={() => startTransition(() => requestTeamReason(t.id))}
                    >
                      Request explanation
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
