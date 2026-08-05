import { NextResponse } from "next/server";
import { fetchGcpCostByProjectThisMonth } from "@/lib/gcp-billing";
import { supabaseAdmin } from "@/lib/supabase";

export async function GET() {
  // These endpoints ran on a schedule behind a shared secret in the original
  // portal. In the demo they simply refresh the local data, so there is nothing
  // to protect and nothing to configure.

  const supabase = supabaseAdmin();
  const results: { label: string; teamName?: string; monthCost?: number; error?: string }[] = [];

  try {
    const [{ data: geminiKeys }, costsByProject] = await Promise.all([
      supabase
        .from("api_keys")
        .select("team_id, provider_hash, teams:team_id(name)")
        .eq("service", "Gemini")
        .not("provider_hash", "is", null)
        .neq("status", "revoked"),
      fetchGcpCostByProjectThisMonth(),
    ]);

    const costByGcpProject = new Map(costsByProject.map((r) => [r.projectId, r.costUsd]));

    if (costsByProject.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "The billing export contains no data. Skipping rather than recording zero " +
            "(check the status under Billing data check on the Gemini usage screen).",
        },
        { status: 500 }
      );
    }

    for (const row of geminiKeys ?? []) {
      const teamName = (row.teams as unknown as { name: string } | null)?.name ?? "-";
      const label = `Gemini (${teamName} Project)`;
      try {
        const monthCost = costByGcpProject.get(row.provider_hash as string) ?? 0;
        const { error } = await supabase.from("usage_logs").insert({
          model: "ALL",
          provider: label,
          team_id: row.team_id,
          tokens_in: null,
          tokens_out: null,
          cost_usd: monthCost,
          via: "Gemini (GCP)",
        });
        if (error) throw new Error(error.message);
        results.push({ label, teamName, monthCost });
      } catch (err) {
        results.push({ label, teamName, error: String(err) });
      }
    }
  } catch (err) {
    results.push({ label: "GCP cost lookup", error: String(err) });
  }

  const hasError = results.some((r) => r.error);
  return NextResponse.json({ ok: !hasError, results }, { status: hasError ? 500 : 200 });
}
