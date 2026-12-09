import Card from "@/components/ui/Card";
import StatCard from "@/components/ui/StatCard";
import FigureStrip from "@/components/ui/FigureStrip";
import { CHART_1 } from "@/lib/chart-colors";
import type { ClaudeCodeActivityPreview } from "@/app/subscription-usage/upload/claude-code-activity-actions";

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const fraction = value / 10 ** exponent;
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return niceFraction * 10 ** exponent;
}

function RankedBarRow({ rank, label, ratio, users, count }: { rank: number; label: string; ratio: number; users: number; count: number }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-6 h-6 shrink-0 rounded-full bg-black/[0.06] dark:bg-white/10 text-xs font-medium flex items-center justify-center">
        {rank}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm truncate mb-1" title={label}>{label}</p>
        <div className="h-1.5 rounded-full bg-black/[0.06] dark:bg-white/10 overflow-hidden">
          <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.max(ratio * 100, 2)}%` }} />
        </div>
      </div>
      <div className="text-right leading-tight shrink-0">
        <div className="text-xs text-[var(--text-strong)]">{users} users</div>
        <div className="text-xs text-[var(--text-faint)]">{count.toLocaleString("en-US")}</div>
      </div>
    </div>
  );
}

function ToolUsageBarChart({ tools }: { tools: { tool: string; invocations: number; error: number }[] }) {
  const max = niceMax(Math.max(1, ...tools.map((t) => t.invocations)));
  const gridCount = 4;
  return (
    <div className="flex flex-col gap-2.5">
      {tools.map((t) => (
        <div key={t.tool} className="flex items-center gap-2">
          <span className="w-24 shrink-0 text-xs text-[var(--text-muted)] truncate" title={t.tool}>{t.tool}</span>
          <div className="relative flex-1 h-4">
            <div className="absolute inset-0 flex justify-between pointer-events-none">
              {Array.from({ length: gridCount + 1 }).map((_, gi) => (
                <div key={gi} className="border-l border-black/[0.06] dark:border-white/[0.08] h-full" />
              ))}
            </div>
            <div
              className="h-full rounded-r-sm"
              style={{ width: `${(t.invocations / max) * 100}%`, background: CHART_1 }}
            />
          </div>
          <span className="w-16 text-right text-xs tabular-nums shrink-0">
            {t.invocations.toLocaleString("en-US")}
            {t.error > 0 && <span className="text-[var(--alarm)]"> ({t.error})</span>}
          </span>
        </div>
      ))}
      <div className="flex justify-between pl-[104px] pr-16 text-[11px] text-black/35 dark:text-white/35">
        {Array.from({ length: gridCount + 1 }).map((_, i) => (
          <span key={i}>{Math.round((max * i) / gridCount).toLocaleString("en-US")}</span>
        ))}
      </div>
    </div>
  );
}

function FeatureAdoptionRow({ label, pct, users, color }: { label: string; pct: number; users: number; color: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-32 shrink-0 text-sm text-[var(--text-strong)] truncate" title={label}>{label}</span>
      <div className="flex-1 h-1.5 rounded-full bg-black/[0.06] dark:bg-white/10 overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${Math.max(pct, 2)}%`, background: color }} />
      </div>
      <span className="w-20 shrink-0 text-right text-xs text-[var(--text-muted)]">
        {pct.toFixed(1)}% · {users} users
      </span>
    </div>
  );
}

export default function ClaudeCodeActivityCard({ data }: { data: ClaudeCodeActivityPreview }) {
  const sortedTools = [...data.toolUsage].sort((a, b) => b.invocations - a.invocations);
  const sortedSkills = [...data.topSkills].sort((a, b) => b.invocations - a.invocations);
  const sortedMcp = [...data.topMcpServers].sort((a, b) => b.invocations - a.invocations);
  const maxSkill = Math.max(1, ...sortedSkills.map((s) => s.invocations));
  const maxMcp = Math.max(1, ...sortedMcp.map((m) => m.invocations));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-[var(--text-faint)]">
          {data.dateRange.from} ~ {data.dateRange.to}
        </p>
        <p className="text-xs text-[var(--text-faint)]">Aggregated across the organisation, not split by user</p>
      </div>

      <FigureStrip columns={2}>
        <StatCard label="Skill usage" value={`${data.skillsInUse ?? 0}`} sub="Skills in use" />
        <StatCard label="MCP servers" value={`${data.knownMcpServers ?? 0}`} sub="Servers connected" />
      </FigureStrip>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {sortedSkills.length > 0 && (
          <Card>
            <h3 className="text-sm font-medium mb-0.5">Skills used</h3>
            <p className="text-xs text-[var(--text-faint)] mb-4">The most-used skills across the organisation</p>
            <div className="flex flex-col gap-3">
              {sortedSkills.map((s, i) => (
                <RankedBarRow key={s.name} rank={i + 1} label={s.name} ratio={s.invocations / maxSkill} users={s.users} count={s.invocations} />
              ))}
            </div>
          </Card>
        )}

        {sortedMcp.length > 0 && (
          <Card>
            <h3 className="text-sm font-medium mb-0.5">MCP servers</h3>
            <p className="text-xs text-[var(--text-faint)] mb-4">The most frequently connected integrations</p>
            <div className="flex flex-col gap-3">
              {sortedMcp.map((m, i) => (
                <RankedBarRow key={m.name} rank={i + 1} label={m.name} ratio={m.invocations / maxMcp} users={m.users} count={m.invocations} />
              ))}
            </div>
          </Card>
        )}

        {sortedTools.length > 0 && (
          <Card>
            <h3 className="text-sm font-medium mb-0.5">Tool invocations</h3>
            <p className="text-xs text-[var(--text-faint)] mb-4">How the team interacts with Claude Code</p>
            <ToolUsageBarChart tools={sortedTools} />
          </Card>
        )}

        {data.featureAdoption.length > 0 && (
          <Card>
            <h3 className="text-sm font-medium mb-0.5">Feature adoption</h3>
            <p className="text-xs text-[var(--text-faint)] mb-4">Share of active users on each feature</p>
            <div className="flex flex-col gap-3">
              {data.featureAdoption.map((f) => (
                <FeatureAdoptionRow key={f.name} label={f.name} pct={f.pct} users={f.users} color={CHART_1} />
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
