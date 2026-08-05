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
}

export async function toggleTeamBlock(teamId: string, nextBlocked: boolean) {
  await assertAdmin();
  const supabase = supabaseAdmin();
  const { error } = await supabase.from("teams").update({ blocked: nextBlocked }).eq("id", teamId);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export async function requestTeamReason(teamId: string) {
  await assertAdmin();
  const supabase = supabaseAdmin();
  const { error } = await supabase
    .from("teams")
    .update({ reason_requested_at: new Date().toISOString() })
    .eq("id", teamId);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}
