"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";

async function assertAdmin() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    throw new Error("Only administrators can do this.");
  }
  return session;
}

export type ClaudeCodeActivityPreview = {
  month: string; // "2026-07"
  dateRange: { from: string; to: string };
  skillsInUse: number;
  knownMcpServers: number;
  toolUsage: { tool: string; invocations: number; success: number; error: number }[];
  topSkills: { name: string; users: number; invocations: number }[];
  topMcpServers: { name: string; users: number; invocations: number }[];
  featureAdoption: { name: string; users: number; pct: number }[];
};

function toNumber(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

function parseSections(text: string): Map<string, string[][]> {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const sections = new Map<string, string[][]>();
  let currentSection: string | null = null;
  let currentRows: string[][] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith("# ")) {
      if (currentSection) sections.set(currentSection, currentRows);
      currentSection = line.slice(2).trim();
      currentRows = [];
      continue;
    }
    if (line === "") continue;
    if (currentSection) currentRows.push(parseCsvLine(rawLine));
  }
  if (currentSection) sections.set(currentSection, currentRows);
  return sections;
}

function parseActivityCsv(buffer: Buffer): ClaudeCodeActivityPreview | null {
  const sections = parseSections(buffer.toString("utf8"));

  const period = sections.get("Period");
  const periodData = period?.[1];
  const from = periodData?.[1]?.trim();
  const to = periodData?.[2]?.trim();
  if (!from || !to) return null;

  function dataRows(sectionName: string): string[][] {
    const section = sections.get(sectionName);
    if (!section || section.length < 2) return [];
    return section.slice(1);
  }

  const overviewMetrics = new Map(dataRows("Usage overview").map((r) => [r[0]?.trim(), toNumber(r[1])]));
  const skillsInUse = overviewMetrics.get("skills_in_use") ?? 0;
  const knownMcpServers = overviewMetrics.get("known_mcp_servers") ?? 0;

  const toolUsage = dataRows("Tool usage")
    .map((r) => ({ tool: r[0]?.trim() ?? "", invocations: toNumber(r[1]), success: toNumber(r[2]), error: toNumber(r[3]) }))
    .filter((r) => r.tool);

  const topSkills = dataRows("Top skills")
    .map((r) => ({ name: r[0]?.trim() ?? "", users: toNumber(r[1]), invocations: toNumber(r[2]) }))
    .filter((r) => r.name);

  const topMcpServers = dataRows("Top MCP servers")
    .map((r) => ({ name: r[0]?.trim() ?? "", users: toNumber(r[2]), invocations: toNumber(r[3]) }))
    .filter((r) => r.name);

  const featureAdoption = dataRows("Feature adoption")
    .map((r) => ({ name: r[0]?.trim() ?? "", users: toNumber(r[1]), pct: toNumber(r[2]) }))
    .filter((r) => r.name);

  return {
    month: from.slice(0, 7),
    dateRange: { from, to },
    skillsInUse,
    knownMcpServers,
    toolUsage,
    topSkills,
    topMcpServers,
    featureAdoption,
  };
}

export async function parseClaudeCodeActivityCsv(
  formData: FormData
): Promise<{ ok: true; preview: ClaudeCodeActivityPreview; previewJson: string } | { ok: false; error: string }> {
  await assertAdmin();

  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, error: "Select a file." };

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const preview = parseActivityCsv(buffer);
    if (!preview) {
      return {
        ok: false,
        error: "That format could not be read. Check that this is the report exported from the Claude Code analytics tab.",
      };
    }
    return { ok: true, preview, previewJson: JSON.stringify(preview) };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export async function commitClaudeCodeActivityCsv(
  previewJson: string
): Promise<{ ok: true; month: string } | { ok: false; error: string }> {
  const session = await assertAdmin();

  let preview: ClaudeCodeActivityPreview;
  try {
    preview = JSON.parse(previewJson);
  } catch {
    return { ok: false, error: "The data could not be re-read. Please upload the file again." };
  }

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("portal_settings").upsert({
    key: `claude_code_activity:${preview.month}`,
    value: JSON.stringify(preview),
    updated_by: session?.user?.email ?? "unknown",
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/usage");
  revalidatePath("/subscription-usage/upload");
  return { ok: true, month: preview.month };
}
