"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";

export async function updateGuide(content: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    return { ok: false, error: "Only administrators can edit this." };
  }

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("portal_settings").upsert({
    key: "ai_tools_guide",
    value: content,
    updated_by: session?.user?.email ?? "unknown",
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/guide");
  return { ok: true };
}
