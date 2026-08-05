import { NextResponse } from "next/server";
import { fetchFirefliesUsers } from "@/lib/fireflies";
import { supabaseAdmin } from "@/lib/supabase";
import { getProviderAccounts } from "@/lib/provider-accounts";

export async function GET() {
  // These endpoints ran on a schedule behind a shared secret in the original
  // portal. In the demo they simply refresh the local data, so there is nothing
  // to protect and nothing to configure.

  const accounts = await getProviderAccounts("fireflies", "usage_key");
  if (accounts.length === 0) {
    return NextResponse.json({ error: "No Fireflies workspace account is registered under Settings." }, { status: 500 });
  }

  const supabase = supabaseAdmin();

  try {
    const users = await fetchFirefliesUsers();
    const today = new Date().toISOString().slice(0, 10);

    const { error: deleteError } = await supabase
      .from("usage_logs")
      .delete()
      .eq("provider", "Fireflies")
      .gte("occurred_at", `${today}T00:00:00Z`)
      .lt("occurred_at", `${today}T23:59:59Z`);
    if (deleteError) throw new Error(deleteError.message);

    const rows = users.map((u) => ({
      model: "ALL",
      provider: "Fireflies",
      tokens_in: Math.round(u.minutesConsumed),
      tokens_out: u.numTranscripts,
      cost_usd: null,
      via: u.email || u.name,
      occurred_at: `${today}T00:00:00Z`,
    }));

    if (rows.length > 0) {
      const { error: insertError } = await supabase.from("usage_logs").insert(rows);
      if (insertError) throw new Error(insertError.message);
    }

    return NextResponse.json({ ok: true, users: rows.length });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err instanceof Error ? err.message : err) }, { status: 500 });
  }
}
