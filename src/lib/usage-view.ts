export const TOKEN_SECTION_TABS = [
  { href: "/usage/openrouter", label: "OpenRouter" },
  { href: "/usage/anthropic", label: "Anthropic" },
  { href: "/usage/openai", label: "OpenAI" },
  { href: "/usage/gemini", label: "Gemini" },
];

export const SUBSCRIPTION_SECTION_TABS = [
  { href: "/usage/claude", label: "Claude" },
  { href: "/usage/chatgpt", label: "ChatGPT" },
  { href: "/usage/supabase", label: "Supabase" },
  { href: "/usage/vercel", label: "Vercel" },
  { href: "/usage/fireflies", label: "Fireflies" },
];

export function formatRequests(n: number) {
  return `${n.toLocaleString("en-US")} requests`;
}

export function formatKrw(n: number) {
  return `₩${n.toLocaleString("en-US")}`;
}

export type ModelUsagePoint = { usd: number; tokens: number };
export type ModelUsageDatum = { date: string; byModel: Record<string, ModelUsagePoint> };
type UsageLogRowForGrouping = {
  model: string;
  tokens_in: number | null;
  tokens_out: number | null;
  cost_usd?: number | string | null;
  occurred_at: string;
  via: string | null;
};

export function groupIntoLatestMonthUsage(rows: UsageLogRowForGrouping[]): {
  month: string | null;
  allData: ModelUsageDatum[];
  agents: string[];
  byAgent: Record<string, ModelUsageDatum[]>;
} {
  if (!rows || rows.length === 0) return { month: null, allData: [], agents: [], byAgent: {} };
  const month = rows[rows.length - 1].occurred_at.slice(0, 7);
  const rowsThisMonth = rows.filter((row) => row.occurred_at.slice(0, 7) === month);

  const byDate = new Map<string, Record<string, ModelUsagePoint>>();
  const byAgentThenDate = new Map<string, Map<string, Record<string, ModelUsagePoint>>>();
  function add(bucket: Record<string, ModelUsagePoint>, model: string, usd: number, tokens: number) {
    const cur = bucket[model] ?? { usd: 0, tokens: 0 };
    bucket[model] = { usd: cur.usd + usd, tokens: cur.tokens + tokens };
  }

  for (const row of rowsThisMonth) {
    const date = row.occurred_at.slice(0, 10);
    const tokens = Number(row.tokens_in ?? 0) + Number(row.tokens_out ?? 0);
    const usd = Number(row.cost_usd ?? 0);

    const models = byDate.get(date) ?? {};
    add(models, row.model, usd, tokens);
    byDate.set(date, models);

    const agent = row.via ?? "(unknown)";
    const byDateForAgent = byAgentThenDate.get(agent) ?? new Map<string, Record<string, ModelUsagePoint>>();
    const agentModels = byDateForAgent.get(date) ?? {};
    add(agentModels, row.model, usd, tokens);
    byDateForAgent.set(date, agentModels);
    byAgentThenDate.set(agent, byDateForAgent);
  }

  const allData = [...byDate.entries()]
    .map(([date, byModel]) => ({ date, byModel }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const agents = [...byAgentThenDate.keys()].sort();
  const byAgent = Object.fromEntries(
    agents.map((agent) => [
      agent,
      [...(byAgentThenDate.get(agent) ?? new Map()).entries()]
        .map(([date, byModel]) => ({ date, byModel }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    ])
  );

  return { month, allData, agents, byAgent };
}

export function toPieData(entries: { label: string; usage: number; requests: number }[]) {
  const totalUsage = entries.reduce((sum, e) => sum + e.usage, 0);
  if (totalUsage > 0) {
    return { data: entries.map((e) => ({ label: e.label, value: e.usage })), byRequests: false };
  }
  return { data: entries.map((e) => ({ label: e.label, value: e.requests })), byRequests: true };
}

export function teamScopedLabel(teamName: string, label: string): string {
  return label.includes(teamName) ? label : `${teamName} · ${label}`;
}

export function hasNonZeroValue(data: { value: number }[]): boolean {
  return data.some((d) => d.value > 0);
}
