import { NextResponse } from "next/server";
import { fetchVercelMonthCost } from "@/lib/vercel";
import { supabaseAdmin } from "@/lib/supabase";
import { getProviderAccounts } from "@/lib/provider-accounts";

export async function GET() {
  // These endpoints ran on a schedule behind a shared secret in the original
  // portal. In the demo they simply refresh the local data, so there is nothing
  // to protect and nothing to configure.

  const accounts = await getProviderAccounts("vercel", "usage_key");
  if (accounts.length === 0) {
    return NextResponse.json({ error: "No hosting platform account is registered under Settings." }, { status: 500 });
  }

  try {
    const monthCost = await fetchVercelMonthCost();
    const supabase = supabaseAdmin();
    const { error } = await supabase.from("usage_logs").insert({
      model: "ALL",
      provider: "Vercel",
      tokens_in: null,
      tokens_out: null,
      cost_usd: monthCost,
      via: "Vercel Billing API",
    });
    if (error) throw new Error(error.message);
    return NextResponse.json({ ok: true, monthCost });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err instanceof Error ? err.message : err) }, { status: 500 });
  }
}
