import { supabaseAdmin } from "@/lib/supabase";
import { fetchKeyActivityRaw, getOpenRouterProxyKeyUsage } from "@/lib/openrouter";
import { fetchOpenAICostByProjectAndModel } from "@/lib/openai";
import { fetchAnthropicCostByWorkspaceAndModelMulti } from "@/lib/anthropic";
import { getAllAnthropicAdminCostKeys } from "@/lib/provider-accounts";
import { getAdminCostKey } from "@/lib/provider-accounts";

const UNUSED_GRACE_DAYS = 30;
const IDLE_DAYS = 30;
const AWAITING_KEY_STALE_DAYS = 14;

export type StaleKeyConfidence = "high" | "low";

export type StaleKey = {
  id: string;
  label: string;
  service: string;
  teamName: string;
  projectName: string | null;
  status: string;
  reason: string;
  confidence: StaleKeyConfidence;
  createdOn: string | null;
  lastCopiedAt: string | null;
};

function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.floor((Date.now() - t) / 86400000);
}

type KeyRow = {
  id: string;
  label: string;
  service: string;
  status: string;
  provider_hash: string | null;
  team_id: string | null;
  project_id: string | null;
  created_on: string | null;
  created_at?: string | null;
};

export async function findStaleKeys(): Promise<StaleKey[]> {
  const supabase = supabaseAdmin();
  const [{ data: keys }, { data: teams }, { data: projects }, { data: copyLogs }] = await Promise.all([
    supabase
      .from("api_keys")
      .select("id, label, service, status, provider_hash, team_id, project_id, created_on, created_at")
      .neq("status", "revoked"),
    supabase.from("teams").select("id, name"),
    supabase.from("projects").select("id, name, approval_status"),
    supabase.from("key_copy_log").select("api_key_id, copied_at").order("copied_at", { ascending: false }),
  ]);

  const teamName = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const project = new Map((projects ?? []).map((p) => [p.id, p]));

  const lastCopied = new Map<string, string>();
  for (const log of copyLogs ?? []) {
    if (log.api_key_id && !lastCopied.has(log.api_key_id)) lastCopied.set(log.api_key_id, log.copied_at);
  }

  const rows = (keys ?? []) as KeyRow[];
  const base = (row: KeyRow, reason: string, confidence: StaleKeyConfidence): StaleKey => ({
    id: row.id,
    label: row.label,
    service: row.service,
    teamName: (row.team_id && teamName.get(row.team_id)) || "-",
    projectName: (row.project_id && project.get(row.project_id)?.name) || null,
    status: row.status,
    reason,
    confidence,
    createdOn: row.created_on ?? row.created_at ?? null,
    lastCopiedAt: lastCopied.get(row.id) ?? null,
  });

  const out: StaleKey[] = [];
  const claimed = new Set<string>();

  function add(entry: StaleKey) {
    if (claimed.has(entry.id)) return;
    claimed.add(entry.id);
    out.push(entry);
  }

  for (const row of rows) {
    const age = daysSince(row.created_on ?? row.created_at ?? null);

    if (row.project_id && project.get(row.project_id)?.approval_status === "rejected") {
      add(base(row, "The project this key belongs to was rejected, so there is no basis for using it.", "high"));
      continue;
    }

    if (row.status === "awaiting_key" && age !== null && age >= AWAITING_KEY_STALE_DAYS) {
      add(
        base(
          row,
          `Registered ${age} days ago and still has no key. Register the key if it was issued in the console, or clear this entry.`,
          "high"
        )
      );
    }
  }

  const openRouterKeys = rows.filter(
    (r) => r.service === "OpenRouter" && r.status === "active" && r.provider_hash && !claimed.has(r.id)
  );
  await Promise.all(
    openRouterKeys.map(async (row) => {
      try {
        const info = await getOpenRouterProxyKeyUsage(row.provider_hash as string);
        const age = daysSince(row.created_on ?? row.created_at ?? null);

        if (info.usage <= 0) {
          if (age === null || age >= UNUSED_GRACE_DAYS) {
            add(base(row, `Never used in the ${age ?? "?"} days since it was issued (cumulative spend $0).`, "high"));
          }
          return;
        }

        const activity = await fetchKeyActivityRaw(row.provider_hash as string);
        if (activity.length === 0) {
          add(
            base(
              row,
              `No usage in the last ${IDLE_DAYS} days (cumulative spend $${info.usage.toFixed(2)}).`,
              "high"
            )
          );
        }
      } catch {
      }
    })
  );

  const spentThisMonth = new Set<string>();
  const [openAiOk, anthropicOk] = await Promise.all([
    (async () => {
      const openaiAdminKey = await getAdminCostKey("openai");
      if (!openaiAdminKey) return false;
      try {
        for (const r of await fetchOpenAICostByProjectAndModel(openaiAdminKey)) {
          if (r.costUsd > 0) spentThisMonth.add(r.projectId);
        }
        return true;
      } catch {
        return false;
      }
    })(),
    (async () => {
      try {
        const adminKeys = await getAllAnthropicAdminCostKeys();
        if (adminKeys.length === 0) return false;
        for (const r of await fetchAnthropicCostByWorkspaceAndModelMulti(adminKeys)) {
          if (r.costUsd > 0) spentThisMonth.add(r.workspaceId);
        }
        return true;
      } catch {
        return false;
      }
    })(),
  ]);

  {
    for (const row of rows) {
      if (claimed.has(row.id)) continue;
      if (row.service === "OpenAI" ? !openAiOk : row.service === "Anthropic" ? !anthropicOk : true) continue;
      if (row.status !== "active" || !row.provider_hash) continue;
      if (spentThisMonth.has(row.provider_hash)) continue;

      const age = daysSince(row.created_on ?? row.created_at ?? null);
      if (age !== null && age < UNUSED_GRACE_DAYS) continue;

      const copiedDaysAgo = daysSince(lastCopied.get(row.id) ?? null);
      if (copiedDaysAgo !== null && copiedDaysAgo < IDLE_DAYS) continue;

      add(
        base(
          row,
          copiedDaysAgo === null
            ? "Spend is $0 this month and the key has never been copied from the portal."
            : `Spend is $0 this month and the key was last copied ${copiedDaysAgo} days ago.`,
          "low"
        )
      );
    }
  }

  return out.sort((a, b) => {
    if (a.confidence !== b.confidence) return a.confidence === "high" ? -1 : 1;
    return (a.createdOn ?? "").localeCompare(b.createdOn ?? "");
  });
}
