"use client";

import { useState } from "react";
import ModelUsageChart, { type UsageMetric } from "@/components/model-usage-chart";
import type { ModelUsageDatum } from "@/lib/usage-view";

const ALL_AGENTS = "All";

export default function ModelUsageAgentFilter({
  agents,
  allData,
  dataByAgent,
  metric = "tokens",
}: {
  agents: string[];
  allData: ModelUsageDatum[];
  dataByAgent: Record<string, ModelUsageDatum[]>;
  metric?: UsageMetric;
}) {
  const [selected, setSelected] = useState(ALL_AGENTS);

  if (agents.length <= 1) {
    return <ModelUsageChart data={allData} metric={metric} />;
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex items-center gap-2 text-xs text-[var(--text-muted)] self-start">
        Agent
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1.5 text-sm focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
        >
          <option value={ALL_AGENTS}>{ALL_AGENTS}</option>
          {agents.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </label>
      <ModelUsageChart data={selected === ALL_AGENTS ? allData : dataByAgent[selected] ?? []} metric={metric} />
    </div>
  );
}
