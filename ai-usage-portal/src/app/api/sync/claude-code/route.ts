import { NextRequest, NextResponse } from "next/server";
import { fetchClaudeCodeAnalyticsForDay } from "@/lib/anthropic";
import { supabaseAdmin } from "@/lib/supabase";
import { CLAUDE_CODE_ANALYTICS_PROVIDER } from "@/lib/claude-usage-constants";
import { getAllAnthropicAdminCostKeys } from "@/lib/provider-accounts";

export async function GET(req: NextRequest) {
  // These endpoints ran on a schedule behind a shared secret in the original
  // portal. In the demo they simply refresh the local data, so there is nothing
  // to protect and nothing to configure.

  const adminKey = (await getAllAnthropicAdminCostKeys())[0];
  if (!adminKey) {
    return NextResponse.json(
      { error: "No Anthropic cost-reporting account is registered under Settings." },
      { status: 500 }
    );
  }

  // The original portal exposed the provider's raw response here for
  // diagnosis. This build has no provider to call, so it reports what it
  // resolved locally instead.
  if (req.nextUrl.searchParams.get("debug") === "1") {
    const debugDate = req.nextUrl.searchParams.get("date") ?? new Date().toISOString().slice(0, 10);
    const records = await fetchClaudeCodeAnalyticsForDay(debugDate);
    return NextResponse.json({
      requestedDate: debugDate,
      keyUsedSource: "provider_accounts",
      status: 200,
      records: records.length,
      sample: records.slice(0, 3),
    });
  }

  const daysParam = Number(req.nextUrl.searchParams.get("days") ?? "1");
  const days = Number.isFinite(daysParam) && daysParam > 0 ? Math.min(daysParam, 90) : 1;
  const includeToday = req.nextUrl.searchParams.get("include_today") === "1";
  const startOffset = includeToday ? 0 : 1;

  const supabase = supabaseAdmin();
  const results: { date: string; records?: number; error?: string }[] = [];

  for (let i = startOffset; i <= days; i++) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - i);
    const date = d.toISOString().slice(0, 10);

    try {
      const records = await fetchClaudeCodeAnalyticsForDay(date);

      const { error: deleteError } = await supabase
        .from("usage_logs")
        .delete()
        .eq("provider", CLAUDE_CODE_ANALYTICS_PROVIDER)
        .gte("occurred_at", `${date}T00:00:00Z`)
        .lt("occurred_at", `${date}T23:59:59Z`);
      if (deleteError) throw new Error(deleteError.message);

      const rows = records.flatMap((r) =>
        r.modelBreakdown.map((m) => ({
          model: m.model,
          provider: CLAUDE_CODE_ANALYTICS_PROVIDER,
          tokens_in: m.inputTokens,
          tokens_out: m.outputTokens,
          cost_usd: m.costUsd,
          via: r.actor,
          occurred_at: `${date}T00:00:00Z`,
        }))
      );

      if (rows.length > 0) {
        const { error: insertError } = await supabase.from("usage_logs").insert(rows);
        if (insertError) throw new Error(insertError.message);
      }

      results.push({ date, records: rows.length });
    } catch (err) {
      results.push({ date, error: String(err instanceof Error ? err.message : err) });
    }
  }

  const hasError = results.some((r) => r.error);
  return NextResponse.json({ ok: !hasError, results }, { status: hasError ? 500 : 200 });
}
