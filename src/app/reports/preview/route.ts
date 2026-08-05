import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { canViewInsights } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { gatherReportFigures, type ReportContent } from "@/lib/reports";
import { buildReportEmailHtml } from "@/lib/report-email-template";

export async function GET() {
  const session = await auth();
  if (!canViewInsights(session?.user?.email)) {
    return NextResponse.json({ error: "You do not have permission." }, { status: 403 });
  }

  const supabase = supabaseAdmin();
  const { data: rows } = await supabase
    .from("reports")
    .select("content, generated_by")
    .order("created_at", { ascending: false })
    .limit(1);

  const row = rows?.[0];
  if (!row) {
    return new NextResponse("No reports have been generated yet. Use “Generate report now” first.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  let content: ReportContent;
  try {
    const parsed = JSON.parse(row.content);
    content =
      parsed && typeof parsed === "object" && "summary" in parsed
        ? (parsed as ReportContent)
        : { summary: String(row.content), teamHighlights: "", modelUsage: "", suggestions: [], nextChecks: [] };
  } catch {
    content = { summary: String(row.content), teamHighlights: "", modelUsage: "", suggestions: [], nextChecks: [] };
  }

  const figures = await gatherReportFigures();
  const by = String(row.generated_by ?? "").split(":").slice(1).join(":");
  const modelLabel = by.includes("/") ? by : undefined;

  const html = buildReportEmailHtml({
    ...figures,
    content,
    modelLabel,
    portalUrl: "",
  });

  return new NextResponse(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
