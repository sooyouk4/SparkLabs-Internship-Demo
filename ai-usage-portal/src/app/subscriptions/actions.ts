"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { supabaseAdmin } from "@/lib/supabase";

export async function logSubscriptionUsage(
  subscriptionId: string,
  projectId: string,
  purpose: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "You must be signed in." };
  if (!projectId) return { ok: false, error: "Select a project." };
  if (!purpose.trim()) return { ok: false, error: "Enter a purpose." };

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("subscription_usage_log").insert({
    subscription_id: subscriptionId,
    project_id: projectId,
    purpose: purpose.trim(),
    used_by: session.user.email ?? "unknown",
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/projects");
  return { ok: true };
}
