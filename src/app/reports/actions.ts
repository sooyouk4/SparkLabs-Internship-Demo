"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { generateReport } from "@/lib/reports";
import { emailReportIfConfigured } from "@/lib/send-report-email";

export async function generateReportNow(): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    return { ok: false, error: "Only administrators can create this." };
  }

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
    } = await generateReport();
    const supabase = supabaseAdmin();
    const { error } = await supabase.from("reports").insert({
      period_label: periodLabel,
      content: JSON.stringify(content),
      anomalies,
      generated_by: `manual:${session?.user?.email ?? "unknown"} · ${provider ?? "-"}`,
    });
    if (error) return { ok: false, error: error.message };

    try {
      await emailReportIfConfigured({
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
      });
    } catch {
    }

    revalidatePath("/reports");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}
