/**
 * Builds real attachment bytes from the fixture text.
 *
 * The point is that the demo does not fake document processing. Each seeded
 * attachment is written out as an actual file in its format, and then read back
 * by the same extractor the original system used — so a PDF really goes through
 * the PDF parser, a DOCX really goes through the OOXML path, an XLSX really
 * goes through the spreadsheet reader.
 *
 * One format resists this. A legacy `.hwp` is an OLE compound binary with a
 * proprietary record layout; authoring one here would be inventing a file
 * format rather than demonstrating a parser. Those documents are marked
 * `simulated`, carry a hand-written extraction result, and are labelled as
 * simulated in the interface. They are never presented as parsed.
 */

import { zipSync, strToU8 } from "fflate";
import ExcelJS from "exceljs";
import type { DocFormat } from "@/lib/demo-data/notices";

/* ── PDF ──────────────────────────────────────────────────────────────── */

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const LINES_PER_PAGE = 58;
const LEADING = 13;

/** PDF text strings escape three characters and are Latin-1 only. */
function pdfString(s: string): string {
  return s
    // The fixtures are written in ASCII; anything else is replaced rather than
    // silently mangled into a different glyph.
    .replace(/[^\x20-\x7E]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

/**
 * A small, valid PDF with a real text layer.
 *
 * Pass an empty `lines` array to get a blank page — that is how the "scanned
 * document, no text layer" case is produced, and the extractor genuinely finds
 * nothing in it.
 */
export function buildPdf(lines: string[]): Uint8Array {
  const pages: string[][] = [];
  for (let i = 0; i < Math.max(1, lines.length); i += LINES_PER_PAGE) {
    pages.push(lines.slice(i, i + LINES_PER_PAGE));
  }

  const objects: string[] = [];
  const pageObjNums: number[] = [];

  // 1 catalog, 2 page tree, 3 font, then two objects per page.
  const fontObj = 3;
  let next = 4;
  for (let p = 0; p < pages.length; p++) {
    pageObjNums.push(next);
    next += 2; // page object + its content stream
  }

  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] =
    `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  objects[fontObj] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  pages.forEach((pageLines, i) => {
    const pageNum = pageObjNums[i];
    const contentNum = pageNum + 1;
    objects[pageNum] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      `/Resources << /Font << /F1 ${fontObj} 0 R >> >> /Contents ${contentNum} 0 R >>`;

    const body =
      pageLines.length === 0
        ? ""
        : [
            "BT",
            "/F1 10 Tf",
            `${LEADING} TL`,
            `40 ${PAGE_HEIGHT - 50} Td`,
            ...pageLines.map((l) => `(${pdfString(l)}) Tj T*`),
            "ET",
          ].join("\n");
    objects[contentNum] = `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
  });

  // Serialise, recording where each object starts so the xref table is correct.
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let n = 1; n < objects.length; n++) {
    if (!objects[n]) continue;
    offsets[n] = out.length;
    out += `${n} 0 obj\n${objects[n]}\nendobj\n`;
  }

  const xrefStart = out.length;
  const count = objects.length;
  out += `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let n = 1; n < count; n++) {
    const off = offsets[n] ?? 0;
    out += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  // Every byte written above is ASCII, so the offsets recorded from string
  // positions are byte offsets too.
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}

/* ── OOXML-family helpers ─────────────────────────────────────────────── */

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** A minimal but structurally complete .docx. */
export function buildDocx(lines: string[]): Uint8Array {
  const paragraphs = lines
    .map(
      (l) =>
        `<w:p><w:r><w:t xml:space="preserve">${xmlEscape(l)}</w:t></w:r></w:p>`,
    )
    .join("");

  const document =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>${paragraphs}<w:sectPr/></w:body></w:document>`;

  const contentTypes =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `</Types>`;

  const rels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;

  return zipSync({
    "[Content_Types].xml": strToU8(contentTypes),
    "_rels/.rels": strToU8(rels),
    "word/document.xml": strToU8(document),
  });
}

/**
 * A minimal .hwpx (the OWPML zip format).
 *
 * This is a real zip carrying real section XML, and the extractor reads it the
 * same way it reads one from a portal. It is not a complete OWPML package, so
 * a word processor would not open it — the demo labels these as generated
 * fixtures rather than pretending they came from anywhere.
 */
export function buildHwpx(lines: string[]): Uint8Array {
  const paragraphs = lines
    .map((l) => `<hp:p><hp:run><hp:t>${xmlEscape(l)}</hp:t></hp:run></hp:p>`)
    .join("");

  const section =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" ` +
    `xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph">${paragraphs}</hs:sec>`;

  return zipSync({
    mimetype: strToU8("application/hwp+zip"),
    "Contents/section0.xml": strToU8(section),
  });
}

/** A real workbook, written by the same library that reads spreadsheets here. */
export async function buildXlsx(rows: string[]): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sheet1");
  for (const row of rows) {
    ws.addRow(
      row.split("\t").map((cell) => {
        const t = cell.trim();
        // Keep numbers numeric so the sheet is usable, but leave anything with
        // a unit or a percent sign as text.
        return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : cell;
      }),
    );
  }
  ws.columns.forEach((c) => {
    c.width = 34;
  });
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

export function buildTxt(lines: string[]): Uint8Array {
  return strToU8(lines.join("\n"));
}

/** Pack already-generated files into a zip. */
export function buildZip(entries: { name: string; bytes: Uint8Array }[]): Uint8Array {
  const map: Record<string, Uint8Array> = {};
  for (const e of entries) map[e.name] = e.bytes;
  return zipSync(map);
}

/**
 * Generate one attachment.
 * Returns null for formats that cannot be authored here — the caller falls back
 * to a clearly-labelled simulated extraction.
 */
export async function buildDocument(
  format: DocFormat,
  lines: string[],
  entries?: { name: string; format: Exclude<DocFormat, "zip">; body: string[] }[],
): Promise<Uint8Array | null> {
  switch (format) {
    case "pdf":
      return buildPdf(lines);
    case "docx":
      return buildDocx(lines);
    case "hwpx":
      return buildHwpx(lines);
    case "xlsx":
      return buildXlsx(lines);
    case "txt":
      return buildTxt(lines);
    case "zip": {
      const packed: { name: string; bytes: Uint8Array }[] = [];
      for (const e of entries ?? []) {
        const bytes = await buildDocument(e.format, e.body);
        if (bytes) packed.push({ name: e.name, bytes });
      }
      return buildZip(packed);
    }
    case "hwp":
      // Legacy binary compound format — see the note at the top of this file.
      return null;
  }
}

/** MIME type used when an attachment is downloaded from the demo. */
export function mimeOf(ext: string): string {
  switch (ext.toLowerCase()) {
    case "pdf":
      return "application/pdf";
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "xlsx":
      return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    case "hwpx":
      return "application/hwp+zip";
    case "zip":
      return "application/zip";
    case "txt":
      return "text/plain; charset=utf-8";
    default:
      return "application/octet-stream";
  }
}
