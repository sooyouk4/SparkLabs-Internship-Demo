"use client";

import { useCallback } from "react";
import Badge from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import FigureStrip from "@/components/ui/FigureStrip";
import HelpTip from "@/components/help-tip";
import SortableTh, { useTableSort, type SortValue } from "@/components/ui/SortableTh";
import type { MemberAnalyticsPreview } from "@/app/subscription-usage/upload/member-analytics-actions";

function fmt(n: number) {
  return n.toLocaleString("en-US");
}

export default function MemberUsageTable({
  data,
  showSummary = true,
}: {
  data: MemberAnalyticsPreview;
  showSummary?: boolean;
}) {
  const idle = data.members.filter((m) => m.daysActive === 0);

  const valueOf = useCallback((m: MemberAnalyticsPreview["members"][number], key: string): SortValue => {
    switch (key) {
      case "name":
        return m.name || m.email;
      case "seatTier":
        return m.seatTier ?? null;
      case "daysActive":
        return m.daysActive;
      case "chats":
        return m.chats;
      case "messages":
        return m.messages;
      case "codeSessions":
        return m.codeSessions;
      case "estimatedSpendUsd":
        return m.estimatedSpendUsd;
      default:
        return null;
    }
  }, []);
  const { rows: members, sort, toggle } = useTableSort(data.members, valueOf, "estimatedSpendUsd");

  return (
    <div className="flex flex-col gap-4">
      {showSummary && (
        <FigureStrip columns={4}>
          {[
            { label: "Seats", value: fmt(data.seatCount), tone: "" },
            { label: "People active", value: fmt(data.activeCount), tone: "" },
            {
              label: "Idle seats",
              value: fmt(data.idleCount),
              tone: data.idleCount > 0 ? "text-[var(--text-muted)]" : "",
            },
            { label: "Forecast spend", value: `$${data.totalSpendUsd.toFixed(2)}`, tone: "" },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] px-6 py-5 min-w-0">
              <div className="text-md text-[var(--text-muted)]">
                {s.label}
              </div>
              <div
                className={`u-figure text-xl leading-none mt-3 ${
                  s.tone || "text-[var(--text-strong)]"
                }`}
              >
                {s.value}
              </div>
            </div>
          ))}
        </FigureStrip>
      )}

      {idle.length > 0 && (
        <Card tone="warning">
          <h3 className="text-md font-medium text-[var(--text-strong)]">
            {idle.length} seats went completely unused in this period
          </h3>
          <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
            Paying for the seat with nothing recorded against it — {idle.map((m) => m.name || m.email).join(", ")}
          </p>
        </Card>
      )}

      <Card padded={false}>
        <div className="px-4 pt-4 pb-3">
          <h3 className="flex items-center text-md font-medium text-[var(--text-strong)]">
            <span>Usage by member</span>
            <HelpTip text="Taken straight from the member analytics export. The estimated spend is the provider's own estimate and may differ from what is actually billed." />
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-[var(--border)] text-left text-[var(--text-muted)]">
                <SortableTh
                  className="px-4 py-2.5 font-medium whitespace-nowrap"
                  label="Members"
                  sortKey="name"
                  sort={sort}
                  onSort={toggle}
                />
                <SortableTh
                  className="px-4 py-2.5 font-medium whitespace-nowrap"
                  label="Seats"
                  sortKey="seatTier"
                  sort={sort}
                  onSort={toggle}
                />
                <SortableTh
                  className="px-4 py-2.5 font-medium text-right whitespace-nowrap"
                  label="Days active"
                  sortKey="daysActive"
                  sort={sort}
                  onSort={toggle}
                  align="right"
                />
                <SortableTh
                  className="px-4 py-2.5 font-medium text-right whitespace-nowrap"
                  label="Chats"
                  sortKey="chats"
                  sort={sort}
                  onSort={toggle}
                  align="right"
                />
                <SortableTh
                  className="px-4 py-2.5 font-medium text-right whitespace-nowrap"
                  label="Messages"
                  sortKey="messages"
                  sort={sort}
                  onSort={toggle}
                  align="right"
                />
                <SortableTh
                  className="px-4 py-2.5 font-medium text-right whitespace-nowrap"
                  label="Coding sessions"
                  sortKey="codeSessions"
                  sort={sort}
                  onSort={toggle}
                  align="right"
                />
                <SortableTh
                  className="px-4 py-2.5 font-medium text-right whitespace-nowrap"
                  label="Forecast spend"
                  sortKey="estimatedSpendUsd"
                  sort={sort}
                  onSort={toggle}
                  align="right"
                />
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr
                  key={m.email}
                  className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-muted)]"
                >
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-[var(--text-strong)] whitespace-nowrap">{m.name}</div>
                    <div className="text-xs text-[var(--text-faint)] whitespace-nowrap">{m.email}</div>
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    {m.seatTier ? <Badge tone={m.seatTier === "Premium" ? "accent" : "neutral"}>{m.seatTier}</Badge> : "-"}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right tabular-nums whitespace-nowrap ${
 m.daysActive === 0 ? "text-[var(--text-muted)] font-medium" : "text-[var(--text-muted)]"
                    }`}
                  >
                    {m.daysActive === 0 ? "Idle" : fmt(m.daysActive)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[var(--text-muted)]">{fmt(m.chats)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[var(--text-muted)]">{fmt(m.messages)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-[var(--text-muted)]">{fmt(m.codeSessions)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-medium text-[var(--text-strong)]">
                    ${m.estimatedSpendUsd.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
