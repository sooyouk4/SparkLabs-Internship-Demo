"use client";

import { useCallback, useMemo, useState } from "react";
import SubscriptionUsageViewerModal, { type SubscriptionUsageEntry } from "@/components/subscription-usage-viewer-modal";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import SortableTh, { useTableSort, type SortValue } from "@/components/ui/SortableTh";

export type SubscriptionRow = {
  id: string;
  name: string;
  category: string | null;
  teamId: string;
  teamName: string;
  monthlyCostKrw: number;
};

type GroupBy = "team" | "category";

function formatKrw(n: number) {
  return `₩${n.toLocaleString("en-US")}`;
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

export default function SubscriptionTable({
  rows,
  usageBySubscription,
}: {
  rows: SubscriptionRow[];
  usageBySubscription: Record<string, SubscriptionUsageEntry[]>;
}) {
  const [target, setTarget] = useState<SubscriptionRow | null>(null);
  const [search, setSearch] = useState("");
  const [groupBy, setGroupBy] = useState<GroupBy>("team");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) => r.name.toLowerCase().includes(q) || r.teamName.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const valueOf = useCallback((r: SubscriptionRow, key: string): SortValue => {
    switch (key) {
      case "name":
        return r.name;
      case "category":
        return r.category ?? null;
      case "teamName":
        return r.teamName;
      case "monthlyCostKrw":
        return r.monthlyCostKrw;
      default:
        return null;
    }
  }, []);
  const { rows: sortedRows, sort, toggle } = useTableSort(filteredRows, valueOf, "monthlyCostKrw");

  const groups = useMemo(() => {
    const map = new Map<string, SubscriptionRow[]>();
    for (const r of sortedRows) {
      const key = groupBy === "team" ? r.teamName : r.category ?? "Unclassified";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return [...map.entries()]
      .map(([key, groupRows]) => ({
        key,
        rows: groupRows,
        total: groupRows.reduce((sum, r) => sum + r.monthlyCostKrw, 0),
      }))
      .sort((a, b) => b.total - a.total);
  }, [sortedRows, groupBy]);

  function toggleGroup(key: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-5">
      {target && (
        <SubscriptionUsageViewerModal
          open
          subscriptionName={target.name}
          entries={usageBySubscription[target.id] ?? []}
          onClose={() => setTarget(null)}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by service or division"
          className="w-full max-w-xs rounded-lg border border-[var(--border-strong)] bg-transparent px-3 py-1.5 text-sm focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors"
        />
        <div className="flex items-center gap-4 ml-auto border-b border-[var(--border)]">
          {(
            [
              { key: "team", label: "By division" },
              { key: "category", label: "By category" },
            ] as { key: GroupBy; label: string }[]
          ).map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setGroupBy(opt.key)}
              className={`relative pb-2 text-sm font-medium transition-colors ${
                groupBy === opt.key
                  ? "text-[var(--text-strong)]"
                  : "text-[var(--text-faint)] hover:text-[var(--text-strong)]"
              }`}
            >
              {opt.label}
              {groupBy === opt.key && (
                <span className="absolute left-0 right-0 -bottom-px h-0.5 rounded-full bg-[var(--accent)]" />
              )}
            </button>
          ))}
        </div>
      </div>

      {groups.length === 0 && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] px-4 py-6 text-center text-sm text-[var(--text-faint)]">
          {rows.length === 0 ? "No subscriptions registered." : "No results."}
        </div>
      )}

      {groups.map((group) => {
        const isCollapsed = collapsed.has(group.key);
        return (
          <div
            key={group.key}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] overflow-hidden"
          >
            <button
              type="button"
              onClick={() => toggleGroup(group.key)}
              className="w-full flex items-center justify-between gap-3 px-6 py-5 text-left hover:bg-[var(--surface-muted)] transition-colors"
            >
              <span className="flex items-center gap-2.5 font-semibold text-base">
                <ChevronIcon open={!isCollapsed} />
                {group.key}
                <span className="text-sm font-normal text-black/35 dark:text-white/35">
                  {group.rows.length}
                </span>
              </span>
              <span className="text-base font-semibold tabular-nums">{formatKrw(group.total)}</span>
            </button>
            {!isCollapsed && (
              <div className="overflow-x-auto border-t border-[var(--border)]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[var(--surface-muted)] text-left text-black/45 dark:text-white/45">
                      <SortableTh className="px-4 py-2.5 font-medium" label="Service" sortKey="name" sort={sort} onSort={toggle} />
                      {groupBy === "team" ? (
                        <SortableTh className="px-4 py-2.5 font-medium" label="Category" sortKey="category" sort={sort} onSort={toggle} />
                      ) : (
                        <SortableTh className="px-4 py-2.5 font-medium" label="Division" sortKey="teamName" sort={sort} onSort={toggle} />
                      )}
                      <SortableTh
                        className="px-4 py-2.5 font-medium text-right"
                        label="Monthly cost"
                        sortKey="monthlyCostKrw"
                        sort={sort}
                        onSort={toggle}
                        align="right"
                      />
                      <th className="px-4 py-2.5 font-medium text-right">Projects using it</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.rows.map((s) => (
                      <tr
                        key={s.id}
                        className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-muted)] transition-colors"
                      >
                        <td className="px-4 py-2.5 whitespace-nowrap font-medium">{s.name}</td>
                        {groupBy === "team" ? (
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <Badge>{s.category ?? "Unclassified"}</Badge>
                          </td>
                        ) : (
                          <td className="px-4 py-2.5 whitespace-nowrap">{s.teamName}</td>
                        )}
                        <td className="px-4 py-2.5 text-right tabular-nums font-medium whitespace-nowrap">
                          {formatKrw(s.monthlyCostKrw)}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <Button type="button" variant="secondary" size="sm" onClick={() => setTarget(s)}>
                            {(usageBySubscription[s.id] ?? []).length > 0 ? (
                              <>View ({(usageBySubscription[s.id] ?? []).length})</>
                            ) : (
                              "View"
                            )}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
