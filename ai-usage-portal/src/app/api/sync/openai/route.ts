import { NextRequest, NextResponse } from "next/server";
import { fetchOpenAIMonthCost, fetchOpenAICostByProjectAndModel, monthRangeUnix } from "@/lib/openai";
import { supabaseAdmin } from "@/lib/supabase";
import { getAdminCostKey, getProviderAccounts } from "@/lib/provider-accounts";

export async function GET(req: NextRequest) {
  // These endpoints ran on a schedule behind a shared secret in the original
  // portal. In the demo they simply refresh the local data, so there is nothing
  // to protect and nothing to configure.

  const accounts: { label: string; apiKey: string }[] = [];

  try {
    const dbAccounts = await getProviderAccounts("openai", "admin_cost");
    for (const a of dbAccounts) {
      accounts.push({ label: `OpenAI (${a.label})`, apiKey: a.secretValue });
    }
  } catch {
  }

  const seenKeys = new Set<string>();
  const uniqueAccounts = accounts.filter((a) => {
    if (seenKeys.has(a.apiKey)) return false;
    seenKeys.add(a.apiKey);
    return true;
  });
  accounts.length = 0;
  accounts.push(...uniqueAccounts);

  if (accounts.length === 0) {
    return NextResponse.json({ error: "No OpenAI account is registered." }, { status: 500 });
  }

  const monthParam = req.nextUrl.searchParams.get("month");
  if (monthParam && !/^\d{4}-\d{2}$/.test(monthParam)) {
    return NextResponse.json({ error: "month must be in YYYY-MM format." }, { status: 400 });
  }
  const range = monthParam ? monthRangeUnix(monthParam) : undefined;

  const supabase = supabaseAdmin();
  const results: { label: string; monthCost?: number; error?: string }[] = [];

  for (const account of accounts) {
    try {
      const monthCost = await fetchOpenAIMonthCost(account.apiKey, range);

      if (range) {
        const { error: deleteError } = await supabase
          .from("usage_logs")
          .delete()
          .eq("provider", account.label)
          .eq("via", "OpenAI Direct")
          .gte("occurred_at", new Date(range.start * 1000).toISOString())
          .lt("occurred_at", new Date(range.end * 1000).toISOString());
        if (deleteError) throw new Error(deleteError.message);
      }

      const { error } = await supabase.from("usage_logs").insert({
        model: "ALL",
        provider: account.label,
        tokens_in: null,
        tokens_out: null,
        cost_usd: monthCost,
        via: "OpenAI Direct",
        ...(range ? { occurred_at: new Date(range.end * 1000 - 60_000).toISOString() } : {}),
      });
      if (error) throw new Error(error.message);
      results.push({ label: account.label, monthCost });
    } catch (err) {
      results.push({ label: account.label, error: String(err) });
    }
  }

  const projectResults: { label: string; teamName: string; monthCost?: number; error?: string }[] = [];
  const openaiAdminKey = await getAdminCostKey("openai");
  if (openaiAdminKey && !range) {
    try {
      const [{ data: projectKeys }, costsByProject] = await Promise.all([
        supabase
          .from("api_keys")
          .select("label, team_id, provider_hash, teams:team_id(name)")
          .eq("service", "OpenAI")
          .not("provider_hash", "is", null)
          .neq("status", "revoked"),
        fetchOpenAICostByProjectAndModel(openaiAdminKey),
      ]);

      const totalsByProject = new Map<string, number>();
      for (const r of costsByProject) {
        totalsByProject.set(r.projectId, (totalsByProject.get(r.projectId) ?? 0) + r.costUsd);
      }

      const todayStart = new Date();
      todayStart.setUTCHours(0, 0, 0, 0);
      await supabase.from("usage_logs").delete().eq("via", "OpenAI Project").gte("occurred_at", todayStart.toISOString());

      for (const row of projectKeys ?? []) {
        const teamName = (row.teams as unknown as { name: string } | null)?.name ?? "-";
        const label = `OpenAI (${row.label ?? teamName})`;
        try {
          const monthCost = totalsByProject.get(row.provider_hash as string) ?? 0;
          const { error } = await supabase.from("usage_logs").insert({
            model: "ALL",
            provider: label,
            team_id: row.team_id,
            tokens_in: null,
            tokens_out: null,
            cost_usd: monthCost,
            via: "OpenAI Project",
          });
          if (error) throw new Error(error.message);
          projectResults.push({ label, teamName, monthCost });
        } catch (err) {
          projectResults.push({ label, teamName, error: String(err) });
        }
      }
    } catch (err) {
      projectResults.push({ label: "Project cost lookup", teamName: "-", error: String(err) });
    }
  }

  const hasError = results.some((r) => r.error) || projectResults.some((r) => r.error);
  return NextResponse.json({ ok: !hasError, results, projectResults }, { status: hasError ? 500 : 200 });
}
