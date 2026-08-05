"use server";

import * as XLSX from "xlsx";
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

export type DraftSubscriptionRow = {
  name: string;
  category: string | null;
  teamName: string | null;
  teamId: string | null;
  ownerName: string | null;
  monthlyCostKrw: number;
  existingId: string | null;
  note: string | null;
};

function pick(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const v = row[key];
    if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
  }
  return "";
}

const VENDOR_KEYS = ["Merchant (vendor)", "Merchant", "Vendor", "Vendor name", "Merchant name"];
const MEMO_KEYS = ["Memo", "Note"];
const AMOUNT_KEYS = ["Actual amount", "Amount", "Charge amount"];
const DATE_KEYS = ["Expense date", "Expense date", "Payment date", "Date"];
const PARTICIPANT_KEYS = ["Internal attendee", "Owner", "Paid by"];
const CATEGORY_KEYS = ["Category", "Category"];

const AI_KEYWORDS = [
  "anthropic",
  "claude",
  "openai",
  "chatgpt",
  "gpt",
  "genspark",
  "fireflies",
  "vertex",
  "gemini",
  "perplexity",
  "cursor",
  "midjourney",
  "notion ai",
  "vercel",
  "supabase",
];

function parseKrwAmount(raw: string): number {
  const digits = raw.replace(/[^0-9-]/g, "");
  const n = Number(digits);
  return Number.isFinite(n) ? n : 0;
}

// Local classifier for uploaded corporate-card statements.
//
// The original portal sent the candidate rows to a language model to work out
// which service each charge belonged to and which division owned it. This build
// does the same job with deterministic rules so the upload flow works offline
// and produces the same preview table every time.
const SERVICE_RULES: { match: RegExp; name: string }[] = [
  { match: /anthropic|claude/i, name: "Claude (Anthropic)" },
  { match: /openai|chatgpt/i, name: "OpenAI (ChatGPT)" },
  { match: /gemini|vertex|google\s*cloud/i, name: "Google Vertex" },
  { match: /fireflies/i, name: "Fireflies.AI" },
  { match: /genspark/i, name: "GenSpark.AI" },
  { match: /perplexity/i, name: "Perplexity" },
  { match: /cursor/i, name: "Cursor" },
  { match: /copilot|github/i, name: "GitHub Copilot" },
  { match: /midjourney/i, name: "Midjourney" },
  { match: /notion/i, name: "Notion AI" },
  { match: /vercel/i, name: "Vercel" },
  { match: /supabase/i, name: "Supabase" },
];

function serviceNameFor(vendor: string, memo: string): string | null {
  const haystack = `${vendor} ${memo}`;
  return SERVICE_RULES.find((rule) => rule.match.test(haystack))?.name ?? null;
}

// A division named in the memo wins. Failing that, the charge is left
// unassigned so that the reviewer picks the division before saving.
function divisionFor(memo: string, teamNames: string[]): string | null {
  const normalised = memo.toLowerCase();
  return teamNames.find((name) => normalised.includes(name.toLowerCase())) ?? null;
}

type ClassifiedItem = {
  name: string;
  category: string;
  teamName: string | null;
  ownerName: string | null;
  monthlyCostKrw: number;
};

// Charges for the same service and division collapse into one row, priced at
// the mean of the grouped amounts — a representative monthly figure.
function classifyRows(
  candidates: { vendor: string; memo: string; amountRaw: string; participant: string }[],
  teamNames: string[]
): ClassifiedItem[] {
  const groups = new Map<string, { item: ClassifiedItem; amounts: number[] }>();

  for (const candidate of candidates) {
    const name = serviceNameFor(candidate.vendor, candidate.memo);
    if (!name) continue;
    const teamName = divisionFor(candidate.memo, teamNames);
    const key = `${name}::${teamName ?? "-"}`;
    const amount = parseKrwAmount(candidate.amountRaw);

    const existing = groups.get(key);
    if (existing) {
      existing.amounts.push(amount);
      continue;
    }
    groups.set(key, {
      item: {
        name,
        category: "AI tool",
        teamName,
        ownerName: candidate.participant.trim() || null,
        monthlyCostKrw: 0,
      },
      amounts: [amount],
    });
  }

  return [...groups.values()].map(({ item, amounts }) => ({
    ...item,
    monthlyCostKrw: Math.round(amounts.reduce((sum, n) => sum + n, 0) / amounts.length),
  }));
}

export async function parseSubscriptionExcel(
  formData: FormData
): Promise<{ ok: true; rows: DraftSubscriptionRow[]; totalRows: number; candidateRows: number } | { ok: false; error: string }> {
  await assertAdmin();

  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, error: "Select a file." };

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
    const rawRows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(firstSheet, { defval: "" });

    if (rawRows.length === 0) {
      return { ok: false, error: "No rows were read from the spreadsheet. Check that the first sheet contains a table of data." };
    }

    const normalized = rawRows.map((row) => ({
      vendor: pick(row, VENDOR_KEYS),
      memo: pick(row, MEMO_KEYS),
      amountRaw: pick(row, AMOUNT_KEYS),
      date: pick(row, DATE_KEYS),
      participant: pick(row, PARTICIPANT_KEYS),
      category: pick(row, CATEGORY_KEYS),
    }));

    const candidates = normalized.filter((r) => {
      const haystack = `${r.vendor} ${r.memo} ${r.category}`.toLowerCase();
      return AI_KEYWORDS.some((kw) => haystack.includes(kw));
    });

    if (candidates.length === 0) {
      return {
        ok: false,
        error: `${rawRows.length} rows were read, but none looked like AI service charges. Check that the vendor or memo columns contain keywords such as Claude, OpenAI or GenSpark.`,
      };
    }
    if (candidates.length > 400) {
      return { ok: false, error: `${candidates.length} candidate charges is too many to process at once. Split the period and upload it in parts.` };
    }

    const supabase = supabaseAdmin();
    const [{ data: teams }, { data: existingSubs }] = await Promise.all([
      supabase.from("teams").select("id, name").order("name"),
      supabase.from("subscriptions").select("id, name, category, team_id, monthly_cost_krw"),
    ]);

    const teamNames = (teams ?? []).map((t) => t.name);

    const items = classifyRows(candidates, teamNames);

    if (items.length === 0) {
      return { ok: false, error: "No rows in this file could be classified as a subscription." };
    }

    const teamIdByName = new Map((teams ?? []).map((t) => [t.name, t.id]));
    const existingByNameAndTeam = new Map(
      (existingSubs ?? []).map((s) => [`${s.name.trim().toLowerCase()}::${s.team_id}`, s])
    );

    const rows: DraftSubscriptionRow[] = items.map((item) => {
      const name = item.name.trim();
      const teamName = item.teamName;
      const matchedTeamId = teamName ? teamIdByName.get(teamName) ?? null : null;
      const existing = matchedTeamId ? existingByNameAndTeam.get(`${name.toLowerCase()}::${matchedTeamId}`) : null;

      return {
        name,
        category: item.category,
        teamName: matchedTeamId ? teamName : null,
        teamId: matchedTeamId,
        ownerName: item.ownerName,
        monthlyCostKrw: item.monthlyCostKrw,
        existingId: existing?.id ?? null,
        note: existing ? "Existing entry — saving will update the amount." : "New entry",
      };
    });

    return {
      ok: true,
      rows: rows.filter((r) => r.name),
      totalRows: rawRows.length,
      candidateRows: candidates.length,
    };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export async function commitSubscriptionUpload(
  rows: DraftSubscriptionRow[]
): Promise<{ ok: true; created: number; updated: number } | { ok: false; error: string }> {
  const session = await assertAdmin();
  if (rows.length === 0) return { ok: false, error: "There is nothing to save." };

  const supabase = supabaseAdmin();
  let created = 0;
  let updated = 0;

  for (const row of rows) {
    if (!row.name || !row.teamId) continue;

    if (row.existingId) {
      const { error } = await supabase
        .from("subscriptions")
        .update({
          name: row.name,
          category: row.category,
          team_id: row.teamId,
          monthly_cost_krw: row.monthlyCostKrw,
          owner_name: row.ownerName,
        })
        .eq("id", row.existingId);
      if (!error) updated += 1;
    } else {
      const { error } = await supabase.from("subscriptions").insert({
        name: row.name,
        category: row.category,
        team_id: row.teamId,
        monthly_cost_krw: row.monthlyCostKrw,
        owner_name: row.ownerName,
      });
      if (!error) created += 1;
    }
  }

  void session;
  return { ok: true, created, updated };
}
