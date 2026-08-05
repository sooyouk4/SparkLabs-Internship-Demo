"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { TIME_SAVED_KEY, type TimeSavedRates } from "@/lib/time-saved";

async function assertAdmin() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    throw new Error("Only administrators can do this.");
  }
  return session;
}

export async function saveTimeSavedRates(
  rates: TimeSavedRates
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await assertAdmin();

  const n = (v: unknown) => Math.max(0, Number(v) || 0);
  const clean: TimeSavedRates = {
    minutesPerPr: n(rates.minutesPerPr),
    minutesPerChat: n(rates.minutesPerChat),
    minutesPerCodeSession: n(rates.minutesPerCodeSession),
    minutesPerCoworkSession: n(rates.minutesPerCoworkSession),
    minutesPerArtifact: n(rates.minutesPerArtifact),
  };

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("portal_settings").upsert({
    key: TIME_SAVED_KEY,
    value: JSON.stringify(clean),
    updated_by: session?.user?.email ?? "unknown",
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/usage/claude");
  revalidatePath("/");
  return { ok: true };
}
