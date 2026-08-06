import { NextRequest, NextResponse } from "next/server";
import { fetchAnthropicMonthCost, fetchAnthropicWorkspaceCostsMulti, monthRangeRfc3339 } from "@/lib/anthropic";
import { supabaseAdmin } from "@/lib/supabase";
import { getProviderAccounts, getAllAnthropicAdminCostKeys } from "@/lib/provider-accounts";

export async function GET(req: NextRequest) {
  // These endpoints ran on a schedule behind a shared secret in the original
  // portal. In the demo they simply refresh the local data, so there is nothing
  // to protect and nothing to configure.

  const accounts: { label: string; apiKey: string }[] = [];

  let dbAccountsError: string | null = null;
  try {
    const dbAccounts = await getProviderAccounts("anthropic", "admin_cost");
    for (const a of dbAccounts) {
      accounts.push({ label: `Anthropic (${a.label})`, apiKey: a.secretValue });
    }
  } catch (err) {
    dbAccountsError = String(err instanceof Error ? err.message : err);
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
    return NextResponse.json({ error: "No Anthropic account is registered." }, { status: 500 });
  }

  const monthParam = req.nextUrl.searchParams.get("month");
  if (monthParam && !/^\d{4}-\d{2}$/.test(monthParam)) {
    return NextResponse.json({ error: "month must be in YYYY-MM format." }, { status: 400 });
  }
  const range = monthParam ? monthRangeRfc3339(monthParam) : undefined;

  const supabase = supabaseAdmin();
  const results: { label: string; monthCost?: number; error?: string }[] = [];

  for (const account of accounts) {
    try {
      const monthCost = await fetchAnthropicMonthCost(account.apiKey, range);

      if (range) {
        const { error: deleteError } = await supabase
          .from("usage_logs")
          .delete()
          .eq("provider", account.label)
          .eq("via", "Anthropic Direct")
          .gte("occurred_at", range.startingAt)
          .lt("occurred_at", range.endingAt);
        if (deleteError) throw new Error(deleteError.message);
      }

      const { error } = await supabase.from("usage_logs").insert({
        model: "ALL",
        provider: account.label,
        tokens_in: null,
        tokens_out: null,
        cost_usd: monthCost,
        via: "Anthropic Direct",
        ...(range ? { occurred_at: new Date(Date.parse(range.endingAt) - 60_000).toISOString() } : {}),
      });
      if (error) throw new Error(error.message);
      results.push({ label: account.label, monthCost });
    } catch (err) {
      results.push({ label: account.label, error: String(err) });
    }
  }

  const workspaceResults: { label: string; teamName: string; monthCost?: number; error?: string }[] = [];
  const anthropicAdminKeysForWorkspace = range ? [] : await getAllAnthropicAdminCostKeys();
  if (anthropicAdminKeysForWorkspace.length > 0) {
    try {
      const [{ data: workspaceKeys }, costsByWorkspace] = await Promise.all([
        supabase
          .from("api_keys")
          .select("team_id, provider_hash, teams:team_id(name)")
          .eq("service", "Anthropic")
          .not("provider_hash", "is", null)
          .neq("status", "revoked"),
        fetchAnthropicWorkspaceCostsMulti(anthropicAdminKeysForWorkspace),
      ]);

      for (const row of workspaceKeys ?? []) {
        const teamName = (row.teams as unknown as { name: string } | null)?.name ?? "-";
        const label = `Anthropic (${teamName} Workspace)`;
        try {
          const monthCost = costsByWorkspace.get(row.provider_hash as string) ?? 0;
          const { error } = await supabase.from("usage_logs").insert({
            model: "ALL",
            provider: label,
            team_id: row.team_id,
            tokens_in: null,
            tokens_out: null,
            cost_usd: monthCost,
            via: "Anthropic Workspace",
          });
          if (error) throw new Error(error.message);
          workspaceResults.push({ label, teamName, monthCost });
        } catch (err) {
          workspaceResults.push({ label, teamName, error: String(err) });
        }
      }
    } catch (err) {
      workspaceResults.push({ label: "Workspace cost lookup", teamName: "-", error: String(err) });
    }
  }

  const hasError = results.some((r) => r.error) || workspaceResults.some((r) => r.error);
  return NextResponse.json(
    { ok: !hasError, results, workspaceResults, dbAccountsError },
    { status: hasError ? 500 : 200 }
  );
}
