"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { CLAUDE_UPLOAD_PROVIDER } from "@/lib/claude-usage-constants";

async function assertAdmin() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    throw new Error("Only administrators can do this.");
  }
  return session;
}

export type ClaudeUsagePreview = {
  month: string; // "2026-07"
  dateRange: { from: string; to: string };
  totalTokens: number;
  rowCount: number;
  models: string[];
  agents: string[];
};

type ParsedRow = {
  date: string; // YYYY-MM-DD
  model: string;
  agent: string;
  tokensIn: number;
  tokensOut: number;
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

function parseCsv(buffer: Buffer): ParsedRow[] {
  const text = buffer.toString("utf8").replace(/^﻿/, "");
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const col = (name: string) => headers.indexOf(name);
  const dateCol = col("usage_date_utc");
  const modelCol = col("model_version");
  const agentCol = col("api_key");
  const noCacheCol = col("usage_input_tokens_no_cache");
  const cacheWrite5mCol = col("usage_input_tokens_cache_write_5m");
  const cacheWrite1hCol = col("usage_input_tokens_cache_write_1h");
  const cacheReadCol = col("usage_input_tokens_cache_read");
  const outputCol = col("usage_output_tokens");

  if (dateCol === -1 || modelCol === -1) return [];

  const rows: ParsedRow[] = [];
  for (const line of lines.slice(1)) {
    const cells = parseCsvLine(line);
    const date = (cells[dateCol] ?? "").trim();
    const model = (cells[modelCol] ?? "").trim();
    if (!date || !model) continue;
    const agent = (cells[agentCol] ?? "").trim() || "(unknown)";
    const tokensIn =
      toNumber(cells[noCacheCol]) +
      toNumber(cells[cacheWrite5mCol]) +
      toNumber(cells[cacheWrite1hCol]) +
      toNumber(cells[cacheReadCol]);
    const tokensOut = toNumber(cells[outputCol]);
    rows.push({ date, model, agent, tokensIn, tokensOut });
  }
  return rows;
}

function groupByDateModelAndAgent(
  rows: ParsedRow[]
): Map<string, { model: string; agent: string; tokensIn: number; tokensOut: number }> {
  const grouped = new Map<string, { model: string; agent: string; tokensIn: number; tokensOut: number }>();
  for (const r of rows) {
    const key = `${r.date}::${r.model}::${r.agent}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.tokensIn += r.tokensIn;
      existing.tokensOut += r.tokensOut;
    } else {
      grouped.set(key, { model: r.model, agent: r.agent, tokensIn: r.tokensIn, tokensOut: r.tokensOut });
    }
  }
  return grouped;
}

export async function parseClaudeUsageCsv(
  formData: FormData
): Promise<{ ok: true; preview: ClaudeUsagePreview; rowsJson: string } | { ok: false; error: string }> {
  await assertAdmin();

  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, error: "Select a file." };

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const rows = parseCsv(buffer);
    if (rows.length === 0) {
      return {
        ok: false,
        error: "No rows were read. Check that this is the CSV exported from the Anthropic console's Usage tab.",
      };
    }

    const grouped = groupByDateModelAndAgent(rows);
    const dates = [...grouped.keys()].map((k) => k.split("::")[0]).sort();
    const totalTokens = [...grouped.values()].reduce((sum, r) => sum + r.tokensIn + r.tokensOut, 0);
    const models = [...new Set([...grouped.values()].map((r) => r.model))];
    const agents = [...new Set([...grouped.values()].map((r) => r.agent))];
    const month = dates[0].slice(0, 7);

    const rowsForClient = [...grouped.entries()].map(([key, v]) => ({
      date: key.split("::")[0],
      model: v.model,
      agent: v.agent,
      tokensIn: v.tokensIn,
      tokensOut: v.tokensOut,
    }));

    return {
      ok: true,
      preview: {
        month,
        dateRange: { from: dates[0], to: dates[dates.length - 1] },
        totalTokens,
        rowCount: rowsForClient.length,
        models,
        agents,
      },
      rowsJson: JSON.stringify(rowsForClient),
    };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export async function commitClaudeUsageCsv(
  rowsJson: string
): Promise<{ ok: true; month: string; inserted: number } | { ok: false; error: string }> {
  await assertAdmin();

  let rows: { date: string; model: string; agent: string; tokensIn: number; tokensOut: number }[];
  try {
    rows = JSON.parse(rowsJson);
  } catch {
    return { ok: false, error: "The data could not be re-read. Please upload the file again." };
  }
  if (!rows.length) return { ok: false, error: "There is nothing to save." };

  const months = [...new Set(rows.map((r) => r.date.slice(0, 7)))];
  const supabase = supabaseAdmin();

  function nextMonthStart(month: string): string {
    const [y, m] = month.split("-").map(Number);
    const nextM = m === 12 ? 1 : m + 1;
    const nextY = m === 12 ? y + 1 : y;
    return `${nextY}-${String(nextM).padStart(2, "0")}-01`;
  }

  for (const month of months) {
    const { error } = await supabase
      .from("usage_logs")
      .delete()
      .eq("provider", CLAUDE_UPLOAD_PROVIDER)
      .gte("occurred_at", `${month}-01`)
      .lt("occurred_at", nextMonthStart(month));
    if (error) return { ok: false, error: error.message };
  }

  const { error: insertError } = await supabase.from("usage_logs").insert(
    rows.map((r) => ({
      model: r.model,
      provider: CLAUDE_UPLOAD_PROVIDER,
      tokens_in: r.tokensIn,
      tokens_out: r.tokensOut,
      cost_usd: null,
      via: r.agent,
      occurred_at: `${r.date}T00:00:00Z`,
    }))
  );
  if (insertError) return { ok: false, error: insertError.message };

  revalidatePath("/usage");
  revalidatePath("/subscription-usage");
  return { ok: true, month: months.sort().reverse()[0], inserted: rows.length };
}
