import { supabaseAdmin } from "@/lib/supabase";
import {
  fetchKeyActivityRaw,
  aggregateActivityByDate,
  getOpenRouterProxyKeyUsage,
  openRouterChatCompletion,
} from "@/lib/openrouter";
import { computeAllProjectModelUsage } from "@/lib/project-model-usage";
import { getTimeSavedSummary } from "@/lib/time-saved-summary";
import { geminiGenerateJson, hasGeminiKey } from "@/lib/gemini-llm";

export type ChartPoint = { label: string; value: number };

const REPORT_MODEL = "google/gemini-2.5-flash";

export type ReportContent = {
  summary: string;
  teamHighlights: string;
  modelUsage: string;
  suggestions: string[];
  nextChecks: string[];
};

export type LimitAlert = {
  label: string;
  teamName: string;
  projectName: string | null;
  usage: number;
  limit: number;
  disabled: boolean;
};

export type Anomaly = {
  label: string;
  teamName: string;
  projectName: string | null;
  reason: string;
  latestDayUsage: number;
  baselineDailyUsage: number;
};

function detectAnomaly(daily: { date: string; usage: number }[]): { flagged: boolean; reason: string; latest: number; baseline: number } {
  if (daily.length < 4) return { flagged: false, reason: "", latest: 0, baseline: 0 };

  const latestDay = daily[daily.length - 1];
  const priorDays = daily.slice(0, -1);
  const baseline = priorDays.reduce((sum, d) => sum + d.usage, 0) / priorDays.length;
  const total = daily.reduce((sum, d) => sum + d.usage, 0);

  if (baseline > 0.01 && latestDay.usage > baseline * 5 && latestDay.usage > 1) {
    return {
      flagged: true,
      reason: `The most recent day ($${latestDay.usage.toFixed(2)}) is more than five times the preceding average ($${baseline.toFixed(2)})`,
      latest: latestDay.usage,
      baseline,
    };
  }
  if (total > 5 && latestDay.usage / total > 0.8) {
    return {
      flagged: true,
      reason: `Over 80% of the last 30 days' spend fell on a single day ($${latestDay.usage.toFixed(2)})`,
      latest: latestDay.usage,
      baseline,
    };
  }
  return { flagged: false, reason: "", latest: latestDay.usage, baseline };
}

const SYSTEM_PROMPT = `You analyse a company's internal AI spend and usage for its finance and operations team.
You are given the company's real spend and usage data as JSON below. Base your analysis on that data alone.
Never invent a number that is not in the data — write "Not enough data" instead.
The "anomalies" array has already been calculated by rule and flagged as unusual usage. It is displayed
separately on screen, so there is no need to repeat it in your text.

Reply with this JSON object only, with no other text or markdown:
{
  "summary": "summary for this period, 2-3 sentences",
  "teamHighlights": "division spend highlights — heaviest spenders, sharpest increases — 2-4 sentences",
  "modelUsage": "usage by model and provider, and where the money is concentrated, 2-4 sentences",
  "suggestions": ["one sentence each, focused on reducing cost: alternative models, underused subscriptions, duplicated spend", "..."],
  "nextChecks": ["one sentence each on what to look at next time", "..."]
}
Give 2-4 entries each for suggestions and nextChecks. Write concisely and practically, as if reporting to an executive.`;

function parseReportContent(raw: string): ReportContent {
  const parsed = JSON.parse(raw);
  return {
    summary: String(parsed.summary ?? ""),
    teamHighlights: String(parsed.teamHighlights ?? ""),
    modelUsage: String(parsed.modelUsage ?? ""),
    suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.map(String) : [],
    nextChecks: Array.isArray(parsed.nextChecks) ? parsed.nextChecks.map(String) : [],
  };
}

export async function detectAllAnomalies(): Promise<Anomaly[]> {
  const supabase = supabaseAdmin();
  const [{ data: teams }, { data: projects }, { data: proxyKeys }] = await Promise.all([
    supabase.from("teams").select("id, name"),
    supabase.from("projects").select("id, name"),
    supabase
      .from("api_keys")
      .select("id, label, team_id, project_id, provider_hash")
      .eq("service", "OpenRouter")
      .eq("status", "active"),
  ]);

  const teamNameById = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const projectNameById = new Map((projects ?? []).map((p) => [p.id, p.name]));

  const anomalies: Anomaly[] = [];
  for (const key of proxyKeys ?? []) {
    if (!key.provider_hash) continue;
    try {
      const raw = await fetchKeyActivityRaw(key.provider_hash);
      const daily = aggregateActivityByDate(raw);
      const result = detectAnomaly(daily);
      if (result.flagged) {
        anomalies.push({
          label: key.label,
          teamName: teamNameById.get(key.team_id) ?? "-",
          projectName: key.project_id ? projectNameById.get(key.project_id) ?? null : null,
          reason: result.reason,
          latestDayUsage: result.latest,
          baselineDailyUsage: result.baseline,
        });
      }
    } catch {
    }
  }
  return anomalies;
}

export async function detectLimitAlerts(): Promise<LimitAlert[]> {
  const supabase = supabaseAdmin();
  const [{ data: teams }, { data: projects }, { data: proxyKeys }] = await Promise.all([
    supabase.from("teams").select("id, name"),
    supabase.from("projects").select("id, name"),
    supabase
      .from("api_keys")
      .select("id, label, team_id, project_id, provider_hash, limit_usd")
      .eq("service", "OpenRouter")
      .eq("status", "active")
      .not("limit_usd", "is", null),
  ]);

  const teamNameById = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const projectNameById = new Map((projects ?? []).map((p) => [p.id, p.name]));

  const alerts: LimitAlert[] = [];
  for (const key of proxyKeys ?? []) {
    if (!key.provider_hash) continue;
    try {
      const info = await getOpenRouterProxyKeyUsage(key.provider_hash);
      const limit = info.limit ?? Number(key.limit_usd ?? 0);
      if (!limit) continue;
      const ratio = info.usage / limit;
      if (info.disabled || ratio >= 0.9) {
        alerts.push({
          label: key.label,
          teamName: teamNameById.get(key.team_id) ?? "-",
          projectName: key.project_id ? projectNameById.get(key.project_id) ?? null : null,
          usage: info.usage,
          limit,
          disabled: info.disabled,
        });
      }
    } catch {
    }
  }
  return alerts;
}

export function getReportPeriod(now = new Date()) {
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const target = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prev = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  return {
    targetMonth: key(target),
    prevMonth: key(prev),
    label: `${target.toLocaleString("en-US", { month: "long" })} ${target.getFullYear()}`,
  };
}

export const REPORT_MODEL_CHOICES: Record<string, { id: string; label: string }> = {
  deepseek: { id: "deepseek/deepseek-v3.2", label: "DeepSeek V3.2" },
  gemini: { id: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash" },
  gpt: { id: "openai/gpt-4.1-nano", label: "GPT-4.1 nano" },
};

export function resolveReportModel(key?: string | null) {
  const choice = key ? REPORT_MODEL_CHOICES[key] : undefined;
  return choice ?? { id: null as string | null, label: "Gemini 2.5 Flash" };
}

export type ReportFigures = {
  anomalies: Anomaly[];
  teamSpend: ChartPoint[];
  modelUsage: ChartPoint[];
  totalSpendKrw: number;
  prevSpendKrw: number;
  totalUsageUsd: number;
  totalSavingsKrw: number;
  savedHours: number | null;
  periodLabel: string;
};

export async function gatherReportFigures(
  now = new Date()
): Promise<ReportFigures & { dataset: unknown }> {
  const { targetMonth, prevMonth, label: periodLabel } = getReportPeriod(now);
  const supabase = supabaseAdmin();
  const [{ data: teams }, { data: payments }, { data: subs }, { data: usageLogs }, { data: projects }, { data: topups }] =
    await Promise.all([
      supabase.from("teams").select("id, name"),
      supabase.from("payments").select("team_id, amount_krw, service_name, billed_month"),
      supabase.from("subscriptions").select("team_id, name, monthly_cost_krw"),
      supabase
        .from("usage_logs")
        .select("provider, cost_usd, occurred_at")
        .order("occurred_at", { ascending: false })
        .limit(200),
      supabase.from("projects").select("id, team_id, name, impact_note, estimated_savings_krw"),
      supabase.from("topup_requests").select("team_id, status, requested_amount"),
    ]);

  const teamNameById = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const anomalies = await detectAllAnomalies();

  const withTeamName = <T extends { team_id: string }>(rows: T[] | null) =>
    (rows ?? []).map((r) => ({ ...r, team_name: teamNameById.get(r.team_id) ?? "-" }));

  const inMonth = (billed: string | null | undefined, m: string) => (billed ?? "").startsWith(m);

  const teamSpendMap = new Map<string, number>();
  for (const p of payments ?? []) {
    if (!inMonth(p.billed_month, targetMonth)) continue;
    teamSpendMap.set(p.team_id, (teamSpendMap.get(p.team_id) ?? 0) + Number(p.amount_krw ?? 0));
  }
  for (const s of subs ?? []) {
    teamSpendMap.set(s.team_id, (teamSpendMap.get(s.team_id) ?? 0) + Number(s.monthly_cost_krw ?? 0));
  }

  const subsTotal = (subs ?? []).reduce((sum, s) => sum + Number(s.monthly_cost_krw ?? 0), 0);
  const prevSpendKrw =
    (payments ?? [])
      .filter((p) => inMonth(p.billed_month, prevMonth))
      .reduce((sum, p) => sum + Number(p.amount_krw ?? 0), 0) + subsTotal;
  const teamSpend: ChartPoint[] = [...teamSpendMap.entries()]
    .map(([teamId, value]) => ({ label: teamNameById.get(teamId) ?? "-", value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  const projectModelUsage = await computeAllProjectModelUsage();
  const modelUsageMap = new Map<string, number>();
  for (const p of projectModelUsage) {
    for (const m of p.modelEstimate) {
      modelUsageMap.set(m.model, (modelUsageMap.get(m.model) ?? 0) + m.usageUsd);
    }
  }
  const modelUsage: ChartPoint[] = [...modelUsageMap.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  const totalSpendKrw = [...teamSpendMap.values()].reduce((sum, v) => sum + v, 0);

  const latestByProvider = new Map<string, number>();
  for (const row of usageLogs ?? []) {
    if (!latestByProvider.has(row.provider)) latestByProvider.set(row.provider, Number(row.cost_usd ?? 0));
  }
  const totalUsageUsd = [...latestByProvider.values()].reduce((sum, v) => sum + v, 0);

  const totalSavingsKrw = (projects ?? []).reduce((sum, p) => sum + Number(p.estimated_savings_krw ?? 0), 0);

  const timeSaved = await getTimeSavedSummary();
  const savedHours = timeSaved ? timeSaved.totalHours : null;

  const dataset = {
    teams: (teams ?? []).map((t) => t.name),
    payments: withTeamName(payments),
    subscriptions: withTeamName(subs),
    recent_usage_logs: usageLogs ?? [],
    projects: withTeamName(projects),
    topup_requests: withTeamName(topups),
    anomalies,
  };

  return {
    dataset,
    anomalies,
    teamSpend,
    modelUsage,
    totalSpendKrw,
    prevSpendKrw,
    totalUsageUsd,
    totalSavingsKrw,
    savedHours,
    periodLabel,
  };
}

export async function generateReport(
  now = new Date(),
  modelId: string | null = null
): Promise<ReportFigures & { content: ReportContent; provider: string | null }> {
  const { dataset, ...figures } = await gatherReportFigures(now);
  const payload = JSON.stringify(dataset);

  if (!modelId && (await hasGeminiKey())) {
    const { content: raw, provider } = await geminiGenerateJson({ system: SYSTEM_PROMPT, user: payload });
    return { ...figures, content: parseReportContent(raw), provider };
  }

  const { content: raw, provider } = await openRouterChatCompletion(
    [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: payload },
    ],
    modelId ?? REPORT_MODEL,
    true,
    { data_collection: "deny", allow_fallbacks: false }
  );
  return { ...figures, content: parseReportContent(raw), provider: provider ? `openrouter:${provider}` : "openrouter" };
}
