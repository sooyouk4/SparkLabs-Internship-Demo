"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";

export async function submitTopupRequest(formData: FormData) {
  const requesterName = String(formData.get("requesterName") ?? "").trim();
  const teamId = String(formData.get("teamId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const requestedAmount = Number(formData.get("requestedAmount") ?? 0);

  if (!requesterName || !teamId || !projectId || !reason) {
    throw new Error("Name, division, project and reason are all required.");
  }

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("topup_requests").insert({
    requester_name: requesterName,
    team_id: teamId,
    project_id: projectId,
    reason,
    requested_amount: requestedAmount || null,
    status: "pending",
  });
  if (error) throw new Error(error.message);
  revalidatePath("/topup-requests");
}

export async function updateTopupStatus(id: string, status: "approved" | "rejected") {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    throw new Error("Only administrators can do this.");
  }
  const supabase = supabaseAdmin();
  const { error } = await supabase.from("topup_requests").update({ status }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/topup-requests");
}
