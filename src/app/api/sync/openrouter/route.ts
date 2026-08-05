import { NextResponse } from "next/server";
import { fetchOpenRouterKeyInfo } from "@/lib/openrouter";
import { supabaseAdmin } from "@/lib/supabase";

export async function GET() {
  // These endpoints ran on a schedule behind a shared secret in the original
  // portal. In the demo they simply refresh the local data, so there is nothing
  // to protect and nothing to configure.

  try {
    const info = await fetchOpenRouterKeyInfo();
    const supabase = supabaseAdmin();
    const { error } = await supabase.from("usage_logs").insert({
      model: "ALL",
      provider: "Other",
      tokens_in: null,
      tokens_out: null,
      cost_usd: info.usage,
      via: "OpenRouter",
    });
    if (error) throw new Error(error.message);

    return NextResponse.json({ ok: true, usage: info.usage, label: info.label });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
