"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";

async function assertAdmin() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    throw new Error("Only administrators can do this.");
  }
  return session;
}

export async function addTeamLead(
  teamId: string,
  email: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await assertAdmin();
  if (!teamId) return { ok: false, error: "Select a division." };
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes("@")) return { ok: false, error: "Enter a valid email address." };

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("team_leads").insert({
    team_id: teamId,
    email: normalized,
    added_by: session?.user?.email ?? null,
  });
  if (error) {
    if (error.code === "23505") return { ok: false, error: "That address is already a lead for this division." };
    return { ok: false, error: error.message };
  }
  revalidatePath("/settings");
  return { ok: true };
}

export async function removeTeamLead(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertAdmin();
  const supabase = supabaseAdmin();
  const { error } = await supabase.from("team_leads").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/settings");
  return { ok: true };
}
