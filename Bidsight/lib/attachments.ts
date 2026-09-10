import { inflateSync, unzipSync } from "fflate";
import CFB from "cfb";
import { extractText, getDocumentProxy } from "unpdf";
import {
  classifyDoc,
  ROLE_BUDGET,
  ROLE_ORDER,
  ROLE_SIGNALS,
  selectDocs,
  type DocRole,
} from "@/lib/doc-roles";

/**
 * Pull text out of tender attachments.
 *
 * Why it matters: on-site obligations, KPIs and the staff-cost ratio are not in
 * the tender metadata. They live in the attached statement of work, and without
 * that file those three criteria are guesses.
 *
 * What actually works:
 *  - PDF, HWPX, DOCX, ODT/ODS, XLSX, TXT/CSV, ZIP — extract reliably.
 *  - HWP (the legacy binary format) — **a heuristic, not a parser.** Section
 *    streams are inflated and readable UTF-16LE runs are scraped out. Table
 *    layout and formatting break, but it is enough to find phrases like
 *    "on site", "staff cost" or "no fewer than 20".
 *  - Failure is not an error. It is recorded as `parsed: false` and screening
 *    continues without it, with the loss of confidence stated on screen.
 *
 * In the public demo nothing is downloaded. Attachments are generated locally
 * (`lib/doc-gen.ts`) or supplied by the viewer, and the functions below operate
 * on bytes that are already in memory.
 */

const MAX_FILES_PER_NOTICE = 8;
const MAX_TEXT_PER_FILE = 60_000;

/**
 * How many characters count as a successful extraction.
 * Spreadsheets are exempt from the higher bar — a cost breakdown can legitimately
 * come down to two lines once the empty cells are dropped.
 */
const MIN_TEXT = 50;
const MIN_TEXT_TABLE = 20;

export type AttachmentRef = { name: string; url: string };

export function extOf(name: string, url = ""): string {
  const from = (s: string) =>
    s.split(/[?#]/)[0].match(/\.([a-z0-9]{1,5})$/i)?.[1]?.toLowerCase();
  return from(name) ?? from(url) ?? "";
}

/* ── Per-format extraction ────────────────────────────────────────────── */

async function fromPdf(data: Uint8Array): Promise<string> {
  // pdf.js takes ownership of the buffer it is handed and detaches it, which
  // leaves the caller holding a zero-length view. Anything that keeps the bytes
  // — the download endpoint, a re-parse — would silently get nothing. Give it a
  // copy and keep the original.
  const doc = await getDocumentProxy(new Uint8Array(data));
  const { text } = await extractText(doc, { mergePages: true });
  return Array.isArray(text) ? (text as string[]).join("\n") : String(text);
}

/** Scrape text nodes out of the XML parts of a zip (HWPX / DOCX / ODF). */
function fromOpenXmlZip(data: Uint8Array, pick: (path: string) => boolean): string {
  const files = unzipSync(data);
  const parts: string[] = [];
  for (const [path, bytes] of Object.entries(files)) {
    if (!pick(path)) continue;
    const xml = new TextDecoder("utf-8").decode(bytes);
    parts.push(xmlToText(xml));
  }
  return parts.join("\n");
}

function xmlToText(xml: string): string {
  return (
    xml
      // Paragraph and break tags become newlines (w: DOCX / hp: HWPX / text: ODF)
      .replace(/<\/(w:p|hp:p|hp:linebreak|w:br|text:p|text:h)>/g, "\n")
      .replace(/<(w:br|hp:linebreak|text:line-break)\s*\/>/g, "\n")
      // Table cells become tabs
      .replace(/<\/(w:tc|hp:tc|table:table-cell)>/g, "\t")
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&amp;/g, "&")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
  );
}

/**
 * XLSX — cost breakdowns and price schedules often arrive as spreadsheets. If
 * the staff-cost ratio cannot be read here, the contract-value score is wrong.
 *
 * Unpacked directly rather than through a library: `xl/sharedStrings.xml` holds
 * the string pool and cells point into it with `<c t="s"><v>index</v></c>`.
 * Numbers sit in `<v>` as they are.
 */
function fromXlsx(data: Uint8Array): string {
  const files = unzipSync(data);
  const dec = new TextDecoder("utf-8");

  const shared: string[] = [];
  const ss = files["xl/sharedStrings.xml"];
  if (ss) {
    for (const si of dec.decode(ss).split("</si>")) {
      // Runs inside one <si> are concatenated — formatting splits them apart.
      const parts = [...si.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]);
      if (parts.length) shared.push(unescapeXml(parts.join("")));
    }
  }

  const sheets = Object.keys(files)
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
    .sort();

  const out: string[] = [];
  for (const path of sheets) {
    for (const row of dec.decode(files[path]).split("</row>")) {
      const cells: string[] = [];
      for (const m of row.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
        const attrs = m[1];
        const inner = m[2];
        const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        if (/t="s"/.test(attrs)) {
          cells.push(shared[Number(v)] ?? "");
        } else if (/t="(inlineStr|str)"/.test(attrs)) {
          const t = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join("");
          cells.push(unescapeXml(t || v || ""));
        } else if (v !== undefined) {
          cells.push(v);
        }
      }
      if (cells.some((c) => c.trim())) out.push(cells.join("\t"));
    }
  }
  return out.join("\n");
}

function unescapeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");
}

/**
 * Legacy HWP (5.x) — an OLE compound file. `BodyText/SectionN` streams are
 * raw-deflate compressed and hold UTF-16LE strings scattered through binary
 * records. Rather than parsing the record layout, recover the readable runs.
 */
function fromHwp(data: Uint8Array): string {
  const cfb = CFB.read(data, { type: "buffer" });
  const sections = cfb.FullPaths.map((p, i) => ({ path: p, entry: cfb.FileIndex[i] })).filter(
    (x) => /BodyText\/Section\d+$/i.test(x.path) && x.entry?.content,
  );
  if (sections.length === 0) return "";

  const chunks: string[] = [];
  for (const { entry } of sections) {
    const content = entry.content as Uint8Array | number[];
    const bytes = content instanceof Uint8Array ? content : new Uint8Array(content);
    let raw: Uint8Array;
    try {
      raw = inflateSync(bytes); // stored compressed
    } catch {
      raw = bytes; // stored uncompressed
    }
    chunks.push(scrapeUtf16(raw));
  }
  return chunks.join("\n");
}

/** Recover runs of readable UTF-16LE from a byte stream. */
function scrapeUtf16(buf: Uint8Array): string {
  const out: string[] = [];
  let run: number[] = [];

  const flush = () => {
    if (run.length >= 4) out.push(String.fromCharCode(...run));
    run = [];
  };

  for (let i = 0; i + 1 < buf.length; i += 2) {
    const code = buf[i] | (buf[i + 1] << 8);
    const printable =
      (code >= 0x20 && code <= 0x7e) || // ASCII
      code === 0x0a ||
      code === 0x09 ||
      (code >= 0x00c0 && code <= 0x024f) || // Latin extended
      (code >= 0x2000 && code <= 0x203a); // punctuation
    if (printable) run.push(code);
    else flush();
  }
  flush();

  return out
    .join("\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n");
}

export type ExtractResult = {
  name: string;
  url: string;
  ext: string;
  bytes: number;
  text: string;
  parsed: boolean;
  note: string;
};

/**
 * Extract one file that is already in memory.
 *
 * `depth` guards the ZIP branch — an archive inside an archive is not followed.
 */
export async function extractFromBytes(
  ref: AttachmentRef,
  data: Uint8Array,
  extHint?: string,
  depth = 0,
): Promise<ExtractResult[]> {
  const ext = (extHint ?? extOf(ref.name, ref.url)).toLowerCase();
  const base = { ...ref, ext, bytes: data.byteLength };

  try {
    if (ext === "pdf") {
      const text = await fromPdf(data);
      // A scanned page has no text layer. That is common enough to name rather
      // than report as a generic failure — reading it would need OCR.
      return [
        {
          ...base,
          text: text.slice(0, MAX_TEXT_PER_FILE),
          parsed: text.trim().length >= MIN_TEXT,
          note:
            text.trim().length >= MIN_TEXT
              ? ""
              : "No text layer — appears to be a scanned document. Reading it would require OCR.",
        },
      ];
    }

    if (ext === "hwpx") {
      const text = fromOpenXmlZip(
        data,
        (p) => /^Contents\/.*\.xml$/i.test(p) || /section\d*\.xml$/i.test(p),
      );
      return [
        {
          ...base,
          text: text.slice(0, MAX_TEXT_PER_FILE),
          parsed: text.trim().length >= MIN_TEXT,
          note: "",
        },
      ];
    }

    if (ext === "docx") {
      const text = fromOpenXmlZip(data, (p) => p === "word/document.xml");
      return [
        {
          ...base,
          text: text.slice(0, MAX_TEXT_PER_FILE),
          parsed: text.trim().length >= MIN_TEXT,
          note: "",
        },
      ];
    }

    if (ext === "xlsx" || ext === "xlsm") {
      const text = fromXlsx(data);
      return [
        {
          ...base,
          text: text.slice(0, MAX_TEXT_PER_FILE),
          parsed: text.trim().length >= MIN_TEXT_TABLE,
          note: "",
        },
      ];
    }

    if (ext === "odt" || ext === "ods" || ext === "odp") {
      const text = fromOpenXmlZip(data, (p) => p === "content.xml");
      return [
        {
          ...base,
          text: text.slice(0, MAX_TEXT_PER_FILE),
          parsed: text.trim().length >= MIN_TEXT,
          note: "",
        },
      ];
    }

    if (ext === "hwp") {
      const text = fromHwp(data);
      return [
        {
          ...base,
          text: text.slice(0, MAX_TEXT_PER_FILE),
          parsed: text.trim().length >= MIN_TEXT,
          note: "HWP extraction is heuristic — tables and formatting may be lost.",
        },
      ];
    }

    if (ext === "txt" || ext === "csv" || ext === "md" || ext === "tsv") {
      const text = new TextDecoder("utf-8").decode(data);
      return [
        {
          ...base,
          text: text.slice(0, MAX_TEXT_PER_FILE),
          parsed: text.trim().length > 0,
          note: "",
        },
      ];
    }

    if (ext === "zip" && depth < 1) {
      // Statements of work are frequently posted inside a tender pack.
      const files = unzipSync(data);
      const results: ExtractResult[] = [];
      const inner = selectDocs(
        Object.keys(files).map((path) => ({ name: path })),
        MAX_FILES_PER_NOTICE,
      ).map((f) => f.name);
      for (const path of inner) {
        const innerExt = extOf(path);
        if (!["pdf", "hwp", "hwpx", "docx", "odt", "xlsx", "txt", "csv"].includes(innerExt)) {
          continue;
        }
        results.push(
          ...(await extractFromBytes({ name: path, url: ref.url }, files[path], innerExt, depth + 1)),
        );
      }
      return results.length
        ? results
        : [{ ...base, text: "", parsed: false, note: "No readable document inside the archive" }];
    }

    return [
      { ...base, text: "", parsed: false, note: `Unsupported format (.${ext || "unknown"})` },
    ];
  } catch (e) {
    return [{ ...base, text: "", parsed: false, note: `Extraction failed: ${(e as Error).message}` }];
  }
}

/**
 * Build the excerpt the screening engine reads.
 *
 * Roles get different signal patterns and different budgets. Hunting for
 * "on site" in a tender notice is wasted effort, and a statement of work should
 * not receive the same allowance as a declaration form.
 *
 * Each section is headed `[Statement of Work]` so the screener can say which
 * document a finding came from — a person checking the score needs the source.
 */
function pickLines(text: string, signals: RegExp[], budget: number): string {
  const trimmed = text.trim();
  // Under budget, keep everything. No reason to filter a short document.
  if (trimmed.length <= budget) return trimmed;

  const lines = trimmed.split("\n").map((l) => l.trim()).filter(Boolean);

  // Signal lines plus one either side — tables often put the value on the next row.
  const keep = new Set<number>();
  lines.forEach((line, i) => {
    if (signals.some((p) => p.test(line))) {
      keep.add(i - 1);
      keep.add(i);
      keep.add(i + 1);
    }
  });

  const picked =
    keep.size > 0
      ? [...keep]
          .filter((i) => i >= 0 && i < lines.length)
          .sort((a, b) => a - b)
          .map((i) => lines[i])
      : lines; // no signals at all: take from the top

  const out = picked.join("\n");
  return out.length > budget ? `${out.slice(0, budget)}\n…(truncated)` : out;
}

export function buildExcerpt(results: ExtractResult[], maxChars = 44_000): string {
  const parsed = results
    .filter((r) => r.parsed && r.text.trim())
    .map((r) => ({ ...r, role: classifyDoc(r.name) }))
    .filter((r) => ROLE_BUDGET[r.role] > 0)
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));

  if (parsed.length === 0) return "";

  // Several documents in the same role share that role's budget.
  const perRole = new Map<DocRole, number>();
  for (const r of parsed) perRole.set(r.role, (perRole.get(r.role) ?? 0) + 1);

  const sections: string[] = [];
  let used = 0;

  for (const r of parsed) {
    const budget = Math.floor(ROLE_BUDGET[r.role] / (perRole.get(r.role) ?? 1));
    if (used >= maxChars) break;
    const body = pickLines(r.text, ROLE_SIGNALS[r.role], Math.min(budget, maxChars - used));
    if (!body) continue;
    sections.push(`### [${r.role}] ${r.name}\n${body}`);
    used += body.length;
  }

  return sections.join("\n\n");
}
