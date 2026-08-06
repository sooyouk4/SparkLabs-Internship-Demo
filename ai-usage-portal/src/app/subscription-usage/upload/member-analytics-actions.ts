"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { parseMembersCsv, type MemberAnalyticsPreview } from "@/lib/member-analytics";

export type { MemberAnalyticsPreview, MemberUsageRow } from "@/lib/member-analytics";

async function assertAdmin() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    throw new Error("Only administrators can do this.");
  }
  return session;
}

export async function parseMemberAnalyticsCsv(
  formData: FormData
): Promise<{ ok: true; preview: MemberAnalyticsPreview; previewJson: string } | { ok: false; error: string }> {
  await assertAdmin();

  const file = formData.get("file");
  if (!(file instanceof File)) return { ok: false, error: "Select a file." };

  try {
    const text = Buffer.from(await file.arrayBuffer()).toString("utf8");
    const preview = parseMembersCsv(text, file.name);
    if (!preview) {
      return {
        ok: false,
        error:
          "That format could not be read. Check that this is the member analytics CSV export (members-analytics-….csv).",
      };
    }
    return { ok: true, preview, previewJson: JSON.stringify(preview) };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export async function commitMemberAnalyticsCsv(
  previewJson: string
): Promise<{ ok: true; month: string; seatCount: number } | { ok: false; error: string }> {
  const session = await assertAdmin();

  let preview: MemberAnalyticsPreview;
  try {
    preview = JSON.parse(previewJson);
  } catch {
    return { ok: false, error: "The data could not be re-read. Please upload the file again." };
  }

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("portal_settings").upsert({
    key: `member_analytics:${preview.month}`,
    value: JSON.stringify(preview),
    updated_by: session?.user?.email ?? "unknown",
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/usage/claude");
  revalidatePath("/subscription-usage/upload");
  revalidatePath("/");
  return { ok: true, month: preview.month, seatCount: preview.seatCount };
}
