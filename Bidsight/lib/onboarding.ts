/**
 * Onboarding — getting a new workspace to define "a tender that suits us".
 *
 * The operator wrote its rubric and profile by hand, because it can edit files
 * in the repository. A portfolio company cannot, and asking one to write
 * markdown is where most of them would stop.
 *
 * So the workspace uploads **the spreadsheet it already has** and the profile
 * is assembled from it. The only thing asked for is a file.
 *
 * In the original, that assembly was a model call. Here it is parsing and
 * counting, which is enough for the job — clients, engagement names, years and
 * repeat counts are all present in the sheet. What is lost is prose polish,
 * and the draft is shown for editing before it is used anyway.
 */

import ExcelJS from "exceljs";
import { ascending, descending, type Bands } from "@/lib/tenant-scoring";

/** Cap on how much of an upload is read. */
const MAX_SOURCE_CHARS = 60_000;

export type ParsedUpload = {
  text: string;
  /** Shown to the person — "how many rows were read" catches a wrong file. */
  note: string;
};

/**
 * Turn an uploaded track record into text.
 *
 * Spreadsheets dominate. CSV, TSV and plain text are accepted too. PDF is
 * refused on purpose: a table flattened out of a PDF reads wrongly, and nothing
 * would record that it had.
 */
export async function parseTrackRecordFile(
  filename: string,
  buf: ArrayBuffer,
): Promise<ParsedUpload> {
  const ext = filename.toLowerCase().split(".").pop() ?? "";

  if (ext === "xlsx" || ext === "xlsm") {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const lines: string[] = [];
    let rowCount = 0;

    for (const ws of wb.worksheets) {
      lines.push(`\n## Sheet: ${ws.name}`);
      ws.eachRow((row) => {
        // Use a formula's computed result — the formula string is useless here.
        const cells = (row.values as unknown[]).slice(1).map((v) => {
          if (v === null || v === undefined) return "";
          if (typeof v === "object" && v !== null && "result" in v) {
            return String((v as { result?: unknown }).result ?? "");
          }
          if (typeof v === "object" && v !== null && "text" in v) {
            return String((v as { text?: unknown }).text ?? "");
          }
          if (v instanceof Date) return v.toISOString().slice(0, 10);
          return String(v);
        });
        if (cells.every((c) => !c.trim())) return;
        lines.push(cells.join("\t"));
        rowCount++;
      });
    }
    const text = lines.join("\n").slice(0, MAX_SOURCE_CHARS);
    return {
      text,
      note: `Read ${rowCount} rows from ${wb.worksheets.length} sheet${wb.worksheets.length === 1 ? "" : "s"}`,
    };
  }

  if (["csv", "tsv", "txt", "md"].includes(ext)) {
    const text = new TextDecoder().decode(buf).slice(0, MAX_SOURCE_CHARS);
    const rowCount = text.split("\n").filter((l) => l.trim()).length;
    return { text, note: `Read ${rowCount} rows` };
  }

  throw new Error(
    `Cannot read .${ext}. Spreadsheets (.xlsx), CSV and plain text are accepted. ` +
      "PDF is refused because table structure breaks when it is flattened, and the damage is invisible.",
  );
}

type Project = { client: string; title: string; type: string; year: string };

const CLIENT_HEADERS = /^(client|buyer|buying authority|authority|agency|customer|organisation|organization)$/i;
const TITLE_HEADERS = /^(engagement|project|title|contract|programme|program|name)$/i;
const TYPE_HEADERS = /^(type|category|stream|track)$/i;
const YEAR_HEADERS = /^(year|date|period|delivered)$/i;

/** Split a row on tabs, or on commas when there are no tabs. */
function splitRow(line: string): string[] {
  return (line.includes("\t") ? line.split("\t") : line.split(",")).map((c) => c.trim());
}

/**
 * Find the header row and work out which column is which.
 *
 * Real sheets carry title rows, blank rows and merged headings above the table,
 * so the header is located by content rather than assumed to be row one.
 */
function locateColumns(rows: string[][]): {
  headerIndex: number;
  client: number;
  title: number;
  type: number;
  year: number;
} | null {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const cells = rows[i];
    const client = cells.findIndex((c) => CLIENT_HEADERS.test(c));
    const title = cells.findIndex((c) => TITLE_HEADERS.test(c));
    if (client >= 0 && title >= 0) {
      return {
        headerIndex: i,
        client,
        title,
        type: cells.findIndex((c) => TYPE_HEADERS.test(c)),
        year: cells.findIndex((c) => YEAR_HEADERS.test(c)),
      };
    }
  }
  return null;
}

/**
 * Read engagements out of the uploaded text.
 *
 * When no header row can be found the first two columns are taken as client and
 * engagement — which is what a pasted two-column list looks like — and the
 * caller is told, so a wrong guess is visible rather than silent.
 */
export function extractProjects(source: string): { projects: Project[]; unreadable: string } {
  const rows = source
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("##"))
    .map(splitRow);

  if (rows.length === 0) return { projects: [], unreadable: "The upload contained no rows." };

  const cols = locateColumns(rows);
  const start = cols ? cols.headerIndex + 1 : 0;
  const clientCol = cols ? cols.client : 0;
  const titleCol = cols ? cols.title : 1;

  const projects: Project[] = [];
  let skipped = 0;

  for (let i = start; i < rows.length; i++) {
    const cells = rows[i];
    const client = (cells[clientCol] ?? "").trim();
    const title = (cells[titleCol] ?? "").trim();
    if (!client || !title) {
      if (cells.some((c) => c)) skipped++;
      continue;
    }
    const yearCell = cols && cols.year >= 0 ? (cells[cols.year] ?? "") : cells.join(" ");
    const year = /\b(19|20)\d{2}\b/.exec(yearCell)?.[0] ?? "";
    projects.push({
      client,
      title,
      type: cols && cols.type >= 0 ? (cells[cols.type] ?? "").trim() : "",
      year,
    });
  }

  const notes: string[] = [];
  if (!cols) {
    notes.push(
      "No header row was recognised, so the first two columns were read as buying authority and engagement.",
    );
  }
  if (skipped > 0) {
    notes.push(`${skipped} row${skipped === 1 ? "" : "s"} were skipped for missing an authority or an engagement name.`);
  }

  return { projects, unreadable: notes.join(" ") };
}

function table(header: string[], rows: string[][]): string {
  if (rows.length === 0) return "(nothing found in the upload)\n";
  return [
    `| ${header.join(" | ")} |`,
    `| ${header.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
}

/**
 * Build the profile document from an uploaded track record.
 *
 * Nothing is invented. Counts come from the rows that were read, and anything
 * that could not be read is stated in the document itself rather than filled in
 * with something plausible — this is the evidence the track-record criterion is
 * scored from, so **a few accurate facts beat many convincing ones.**
 */
export function draftProfile(opts: {
  companyName: string;
  sourceText: string;
  /** Anything the workspace typed that the spreadsheet does not show. */
  selfDescription?: string;
}): { markdown: string; unreadable: string; projectCount: number } {
  const { projects, unreadable } = extractProjects(opts.sourceText);

  // Repeat clients: the same authority more than once. Weighted highest for
  // track record, so this table has to be right.
  const byClient = new Map<string, { name: string; years: Set<string>; count: number }>();
  for (const p of projects) {
    const key = p.client.toLowerCase().replace(/\s+/g, " ");
    const hit = byClient.get(key) ?? { name: p.client, years: new Set<string>(), count: 0 };
    hit.count++;
    if (p.year) hit.years.add(p.year);
    byClient.set(key, hit);
  }
  const repeats = [...byClient.values()]
    .filter((c) => c.count >= 2)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const years = projects.map((p) => p.year).filter(Boolean).sort();
  const span = years.length > 0 ? `${years[0]}–${years[years.length - 1]}` : "not stated";

  const parts = [
    `# ${opts.companyName} — company profile and track record`,
    "",
    "> Evidence for the `relevant track record` criterion (5 points).",
    "> Assembled from an uploaded track record — **read it and correct it.**",
    "",
    "## What we do",
    "",
    opts.selfDescription?.trim() ||
      (projects.length > 0
        ? `Delivered ${projects.length} engagement${projects.length === 1 ? "" : "s"} for ${byClient.size} buying ${byClient.size === 1 ? "authority" : "authorities"} (${span}).`
        : "(to be written)"),
    "",
    "## Cumulative results",
    "",
    table(
      ["Measure", "Value"],
      [
        ["Engagements delivered", String(projects.length)],
        ["Buying authorities", String(byClient.size)],
        ["Period covered", span],
        ["Repeat clients", String(repeats.length)],
      ],
    ),
    "",
    "## Repeat clients (weighted highest for track record)",
    "",
    table(
      ["Buying authority", "Times", "Years"],
      repeats.map((c) => [c.name, String(c.count), [...c.years].sort().join(", ") || "—"]),
    ),
    "",
    "## Full track record",
    "",
    table(
      ["Buying authority", "Engagement", "Type", "Year"],
      projects.slice(0, 120).map((p) => [p.client, p.title, p.type || "—", p.year || "—"]),
    ),
  ];

  if (unreadable) {
    parts.push(
      "",
      "---",
      "",
      "> **Not read from the upload**",
      ">",
      `> ${unreadable}`,
      ">",
      "> Fill this in by hand. Whatever is missing makes the track-record judgement less certain.",
    );
  }

  return {
    markdown: `${parts.join("\n")}\n`,
    unreadable,
    projectCount: projects.length,
  };
}

/* ── Filling in the middle of the scoring tables ──────────────────────── */

/**
 * A workspace states only the **ends** — what a 5 looks like and what a 1 looks
 * like. Asking a new workspace to fill 30 cells is where it stops. The ends are
 * the only part anyone actually knows; the middle is just the steps between,
 * so it is interpolated evenly.
 *
 * The filled table is shown immediately and stays editable. Bands nobody has
 * seen would otherwise be applied without anyone realising.
 */
export type ScoringEnds = Record<string, { best: string; worst: string }>;

/** "$3M", "3 million", "300,000", "14 days", "5 people" → a number. */
function readNumber(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/,/g, "");
  if (!s) return null;
  const m = /(\d+(?:\.\d+)?)\s*(m|million|k|thousand)?/.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  const unit = m[2];
  if (unit === "m" || unit === "million") return Math.round(n * 1_000_000);
  if (unit === "k" || unit === "thousand") return Math.round(n * 1_000);
  return Math.round(n);
}

/** Four evenly-spaced values from `best` down to just above `worst`. */
function interpolate(best: number, worst: number): number[] {
  const step = (best - worst) / 4;
  return [0, 1, 2, 3].map((i) => Math.max(0, Math.round(best - step * i)));
}

export function fillScoringBands(opts: {
  ends: ScoringEnds;
  fallback: { deadlineDays: Bands; budgetUsd: Bands; staffCount: Bands };
}): { deadlineDays: Bands; budgetUsd: Bands; staffCount: Bands; filledFromDefaults: string[] } {
  const filledFromDefaults: string[] = [];

  const band = (
    key: string,
    label: string,
    fallback: Bands,
    direction: "desc" | "asc",
  ): Bands => {
    const e = opts.ends[key];
    const best = readNumber(e?.best ?? "");
    const worst = readNumber(e?.worst ?? "");
    if (best === null || worst === null) {
      filledFromDefaults.push(label);
      return fallback;
    }
    if (direction === "desc") {
      if (best <= worst) {
        filledFromDefaults.push(label);
        return fallback;
      }
      return descending(interpolate(best, worst));
    }
    if (best >= worst) {
      filledFromDefaults.push(label);
      return fallback;
    }
    // Fewer is better here, so the ends run the other way.
    const step = (worst - best) / 4;
    return ascending([0, 1, 2, 3].map((i) => Math.max(1, Math.round(best + step * i))));
  };

  return {
    deadlineDays: band("deadline", "submission window", opts.fallback.deadlineDays, "desc"),
    budgetUsd: band("budget", "contract value", opts.fallback.budgetUsd, "desc"),
    staffCount: band("staff", "dedicated headcount", opts.fallback.staffCount, "asc"),
    filledFromDefaults,
  };
}
