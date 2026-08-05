"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";

export async function confirmReconciliation(
  periodLabel: string,
  trackedTotalKrw: number,
  actualTotalKrw: number,
  note: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) return { ok: false, error: "Only administrators can do this." };
  if (!periodLabel) return { ok: false, error: "Enter a period." };
  if (!Number.isFinite(actualTotalKrw) || actualTotalKrw < 0) {
    return { ok: false, error: "Enter a valid actual total." };
  }

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("reconciliations").insert({
    period_label: periodLabel,
    tracked_total_krw: trackedTotalKrw,
    actual_total_krw: actualTotalKrw,
    note: note.trim() || null,
    confirmed_by: session?.user?.email ?? "unknown",
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/reports");
  return { ok: true };
}
