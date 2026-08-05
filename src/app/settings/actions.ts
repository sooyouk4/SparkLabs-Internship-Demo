"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { FX_MANUAL_RATE_KEY, syncUsdKrwRate } from "@/lib/fx";

async function assertAdmin() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    throw new Error("Only administrators can do this.");
  }
  return session;
}

export async function addProviderAccount(formData: FormData) {
  const session = await assertAdmin();

  const provider = String(formData.get("provider") ?? "").trim();
  const kind = String(formData.get("kind") ?? "").trim();
  const label = String(formData.get("label") ?? "").trim();
  const secretValue = String(formData.get("secretValue") ?? "").trim();

  if (!provider || !kind || !label || !secretValue) {
    throw new Error("Fill in every field.");
  }

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("provider_accounts").insert({
    provider,
    kind,
    label,
    secret_value: secretValue,
    created_by: session?.user?.email ?? "unknown",
  });
  if (error) throw new Error(error.message);
  revalidatePath("/settings");
}

export async function updateProviderAccount(
  id: string,
  label: string,
  secretValue: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await assertAdmin();
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }

  if (!label.trim()) return { ok: false, error: "Enter a label." };

  const update: { label: string; secret_value?: string } = { label: label.trim() };
  if (secretValue.trim()) update.secret_value = secretValue.trim();

  const supabase = supabaseAdmin();
  const { error } = await supabase.from("provider_accounts").update(update).eq("id", id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/settings");
  return { ok: true };
}

export async function deactivateProviderAccount(id: string) {
  await assertAdmin();
  const supabase = supabaseAdmin();

  const { data: account } = await supabase.from("provider_accounts").select("provider, label").eq("id", id).single();

  const { error } = await supabase.from("provider_accounts").update({ active: false }).eq("id", id);
  if (error) throw new Error(error.message);

  if (account) {
    const providerLabel = account.provider === "anthropic" ? `Anthropic (${account.label})` : `OpenAI (${account.label})`;
    await supabase.from("usage_logs").delete().eq("provider", providerLabel);
  }

  revalidatePath("/settings");
  revalidatePath("/usage");
  revalidatePath("/");
}

export async function refreshExchangeRateNow(): Promise<
  { ok: true; message: string } | { ok: false; error: string }
> {
  try {
    await assertAdmin();
    const { date, rate } = await syncUsdKrwRate();
    revalidatePath("/settings");
    revalidatePath("/");
    return { ok: true, message: `Refreshed: on ${date}, 1 USD = ${rate.toLocaleString("en-US")} KRW` };
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }
}

export async function setManualExchangeRate(
  value: string
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  try {
    await assertAdmin();
  } catch (err) {
    return { ok: false, error: String(err instanceof Error ? err.message : err) };
  }

  const trimmed = value.trim().replace(/,/g, "");
  const supabase = supabaseAdmin();

  if (trimmed === "") {
    const { error } = await supabase.from("portal_settings").delete().eq("key", FX_MANUAL_RATE_KEY);
    if (error) return { ok: false, error: error.message };
    revalidatePath("/settings");
    revalidatePath("/");
    return { ok: true, message: "Reverted to the automatically updated daily rate." };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return { ok: false, error: "Enter an exchange rate greater than zero." };

  const { error } = await supabase
    .from("portal_settings")
    .upsert({ key: FX_MANUAL_RATE_KEY, value: String(parsed), updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return { ok: false, error: error.message };

  revalidatePath("/settings");
  revalidatePath("/");
  return { ok: true, message: `Fixed rate saved: 1 USD = ${parsed.toLocaleString("en-US")} KRW.` };
}
