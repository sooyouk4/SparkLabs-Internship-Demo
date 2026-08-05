import { NextRequest, NextResponse } from "next/server";
import { generateReport, resolveReportModel } from "@/lib/reports";
import { supabaseAdmin } from "@/lib/supabase";
import { emailReportIfConfigured } from "@/lib/send-report-email";
import { sendEmailSafe } from "@/lib/email";
import { getAdminNotifyEmails } from "@/lib/admins";

export async function GET(req: NextRequest) {
  // These endpoints ran on a schedule behind a shared secret in the original
  // portal. In the demo they simply refresh the local data, so there is nothing
  // to protect and nothing to configure.

  const model = resolveReportModel(req.nextUrl.searchParams.get("model"));

  try {
    const {
      content,
      anomalies,
      teamSpend,
      modelUsage,
      totalSpendKrw,
      prevSpendKrw,
      totalUsageUsd,
      totalSavingsKrw,
      savedHours,
      periodLabel,
      provider,
    } = await generateReport(new Date(), model.id);
    const supabase = supabaseAdmin();
    const { error } = await supabase.from("reports").insert({
      period_label: periodLabel,
      content: JSON.stringify(content),
      anomalies,
      generated_by: `cron:${model.id ?? "gemini-direct"}`,
    });
    if (error) throw new Error(error.message);

    let emailed = false;
    try {
      const result = await emailReportIfConfigured({
        content,
        anomalies,
        teamSpend,
        modelUsage,
        totalSpendKrw,
        prevSpendKrw,
        totalUsageUsd,
        totalSavingsKrw,
        savedHours,
        periodLabel,
        modelLabel: model.label,
      });
      emailed = result.sent;
    } catch {
    }

    return NextResponse.json({ ok: true, emailed, model: model.label, provider });
  } catch (err) {
    const message = String(err instanceof Error ? err.message : err);
    await sendEmailSafe({
      to: getAdminNotifyEmails(),
      subject: "[AI Usage Portal] Monthly report generation failed",
      html: `<div style="font-family:-apple-system,'Malgun Gothic',sans-serif;max-width:600px;margin:0 auto;padding:32px 20px;">
        <p style="font-size:14px;color:#101728;">The monthly report could not be generated, so no report email was sent.</p>
        <p style="font-size:13px;color:#5a6480;">Model: ${model.label}</p>
        <pre style="font-size:12px;color:#5a6480;background:#f1f4fa;padding:12px;border-radius:8px;white-space:pre-wrap;">${message}</pre>
        <p style="font-size:13px;color:#5a6480;">You can retry with "Generate report now" on the portal's Reports screen.</p>
      </div>`,
    });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
