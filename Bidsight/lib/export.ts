import ExcelJS from "exceljs";
import { brand } from "@/lib/brand";
import { daysUntil } from "@/lib/scoring";
import type { DashboardRow } from "@/lib/types";

const STATUS_LABEL: Record<string, string> = {
  pending: "Not reviewed",
  go: "Go",
  skip: "Skip",
};

function fmtDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Export in the same column order the review sheet uses.
 *
 * Rows are always passed in by the caller. An earlier version queried for them
 * when the argument was omitted, which meant that code path ran **without
 * knowing which workspace it was for.** Making the argument required turns that
 * mistake into a compile error.
 */
export async function buildWorkbook(rows: DashboardRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = brand.name;
  const ws = wb.addWorksheet("Tender review", {
    views: [{ state: "frozen", xSplit: 5, ySplit: 2 }],
  });

  const columns: { header: string; key: string; width: number }[] = [
    { header: "Review by", key: "reviewDue", width: 13 },
    { header: "Closes", key: "closesAt", width: 13 },
    { header: "Buyer type", key: "orgType", width: 11 },
    { header: "Buying authority", key: "institution", width: 30 },
    { header: "Tender", key: "title", width: 52 },
    { header: "Link", key: "url", width: 14 },
    { header: "Contract period", key: "period", width: 20 },
    { header: "KPI to watch", key: "kpi", width: 28 },
    { header: "Notes", key: "notes", width: 26 },
    { header: "Decision", key: "status", width: 12 },
    { header: "Outcome", key: "result", width: 18 },
    { header: "Days left", key: "dday", width: 9 },
    { header: "Contract value (USD)", key: "budget", width: 18 },
    { header: "Submission window (5)", key: "sDeadline", width: 12 },
    { header: "Contract value (5)", key: "sBudget", width: 12 },
    { header: "Dedicated headcount (5)", key: "sStaff", width: 12 },
    { header: "On-site requirement (5)", key: "sOnsite", width: 12 },
    { header: "Track record (5)", key: "sTrack", width: 12 },
    { header: "Overall (5)", key: "sOverall", width: 11 },
    { header: "Total (30)", key: "total", width: 10 },
    { header: "Needs review", key: "needsReview", width: 12 },
    { header: "Summary", key: "summary", width: 44 },
    { header: "Screening rationale", key: "recommendation", width: 76 },
    { header: "Reviewer note", key: "memo", width: 30 },
    { header: "Reviewed by", key: "reviewedBy", width: 16 },
  ];

  // Row 1: group headings
  ws.addRow([]);
  ws.getCell(1, 1).value = "Tender details / review";
  ws.mergeCells(1, 1, 1, 11);
  ws.getCell(1, 12).value = "Screening (30)";
  ws.mergeCells(1, 12, 1, 21);
  ws.getCell(1, 22).value = "Rationale";
  ws.mergeCells(1, 22, 1, 25);

  // Row 2: column headings
  ws.addRow(columns.map((c) => c.header));
  ws.columns = columns.map((c) => ({ key: c.key, width: c.width }));

  for (const r of [1, 2]) {
    const row = ws.getRow(r);
    row.font = { bold: true, size: r === 1 ? 11 : 10 };
    row.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    row.height = r === 1 ? 20 : 30;
    row.eachCell((cell) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: r === 1 ? "FFD9D9D9" : "FFF2F2F2" },
      };
      cell.border = {
        top: { style: "thin" },
        bottom: { style: "thin" },
        left: { style: "thin" },
        right: { style: "thin" },
      };
    });
  }

  for (const d of rows) {
    const dday = daysUntil(d.closes_at);
    const row = ws.addRow({
      reviewDue: fmtDate(d.review_due),
      closesAt: fmtDate(d.closes_at),
      orgType: d.review_org_type ?? d.org_type ?? "",
      institution: d.notice_institution || d.demand_institution || "",
      title: d.title,
      url: d.detail_url ? { text: "Open tender", hyperlink: d.detail_url } : "",
      period: d.project_period ?? "",
      kpi: d.kpi_issue ?? "",
      notes: d.notes ?? "",
      status: STATUS_LABEL[d.status ?? "pending"] ?? "Not reviewed",
      result: d.proposal_result ?? "",
      dday: dday ?? "",
      budget: d.budget_estimate ?? d.budget_amount ?? d.estimated_price ?? "",
      sDeadline: d.score_deadline ?? "",
      sBudget: d.score_budget ?? "",
      sStaff: d.score_staff ?? "",
      sOnsite: d.score_onsite ?? "",
      sTrack: d.score_track ?? "",
      sOverall: d.score_overall ?? "",
      total: d.total ?? "",
      needsReview: d.needs_review ? "Yes" : "",
      summary: d.summary ?? "",
      recommendation: d.recommendation ?? "",
      memo: d.memo ?? "",
      reviewedBy: d.reviewed_by ?? "",
    });

    row.alignment = { vertical: "top", wrapText: true };
    row.getCell("budget").numFmt = "#,##0";
    row.getCell("url").font = { color: { argb: "FF1155CC" }, underline: true };

    // Highlight the strongest fits
    if ((d.total ?? 0) >= 24) {
      row.getCell("total").fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFFFF2CC" },
      };
      row.getCell("total").font = { bold: true };
    }
    // Flag anything closing imminently
    if (dday !== null && dday <= 3) {
      row.getCell("closesAt").font = { color: { argb: "FFCC0000" }, bold: true };
    }
  }

  ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: columns.length } };

  // A reader who opens this file away from the app should still be told.
  const note = ws.addRow([]);
  note.getCell(1).value =
    `${brand.name} public demo — all agencies, tenders, documents, people and results in this file are fictional.`;
  ws.mergeCells(note.number, 1, note.number, columns.length);
  note.font = { italic: true, color: { argb: "FF888888" } };

  return Buffer.from(await wb.xlsx.writeBuffer());
}
