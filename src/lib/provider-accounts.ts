import { supabaseAdmin } from "@/lib/supabase";

export type ProviderAccount = {
  id: string;
  provider: string;
  kind: string;
  label: string;
  secretValue: string;
};

// Accounts registered from the Settings screen. Adding a new provider account
// is a web action rather than a code change.
//
// In this demo the stored values are fictional placeholders — there is no
// credential to protect, so nothing is encrypted or decrypted here.
export async function getProviderAccounts(provider: string, kind: string): Promise<ProviderAccount[]> {
  const supabase = supabaseAdmin();
  const { data, error } = await supabase
    .from("provider_accounts")
    .select("id, provider, kind, label, secret_value")
    .eq("provider", provider)
    .eq("kind", kind)
    .eq("active", true);
  if (error) throw new Error(error.message);

  return (data ?? []).map((a) => ({
    id: a.id as string,
    provider: a.provider as string,
    kind: a.kind as string,
    label: a.label as string,
    secretValue: (a.secret_value as string) ?? "",
  }));
}

// The account used to write the monthly report body. Separate from the billing
// lookup credentials, which serve a different purpose entirely.
export async function getGeminiLlmKey(): Promise<string | null> {
  try {
    const accounts = await getProviderAccounts("gemini", "llm");
    return accounts.find((a) => a.secretValue)?.secretValue ?? null;
  } catch {
    return null;
  }
}

// Every registered cost-reporting account, deduplicated. Per-workspace cost
// lookups take this list so that no account is queried twice — which would
// otherwise double the spend figure when the results are merged.
export async function getAllAnthropicAdminCostKeys(): Promise<string[]> {
  const accounts = await getProviderAccounts("anthropic", "admin_cost");
  return [...new Set(accounts.map((a) => a.secretValue).filter(Boolean))];
}

// Every registered OpenAI cost-reporting account, deduplicated — the OpenAI
// counterpart of getAllAnthropicAdminCostKeys.
export async function getAllOpenAiAdminCostKeys(): Promise<string[]> {
  const accounts = await getProviderAccounts("openai", "admin_cost");
  return [...new Set(accounts.map((a) => a.secretValue).filter(Boolean))];
}

// The first registered cost-reporting account for a provider, or null when
// none has been registered yet. Callers use this the way they previously
// checked for a configured credential.
export async function getAdminCostKey(provider: string): Promise<string | null> {
  const accounts = await getProviderAccounts(provider, "admin_cost");
  return accounts.find((a) => a.secretValue)?.secretValue ?? null;
}

export async function hasProviderAccount(provider: string, kind: string): Promise<boolean> {
  try {
    return (await getProviderAccounts(provider, kind)).length > 0;
  } catch {
    return false;
  }
}
