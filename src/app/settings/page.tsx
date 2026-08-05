import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import HelpTip from "@/components/help-tip";
import ProviderAccountForm from "@/components/provider-account-form";
import ProviderAccountList, { type ProviderAccountRow } from "@/components/provider-account-list";
import TeamLeadList, { type TeamLeadRow } from "@/components/team-lead-list";
import ExchangeRateCard from "@/components/exchange-rate-card";
import { describeFxRate, getReferenceRate, FX_MANUAL_RATE_KEY } from "@/lib/fx";
import PageHeader from "@/components/ui/PageHeader";
import Card from "@/components/ui/Card";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/");
  }

  const supabase = supabaseAdmin();
  const [{ data: accounts }, { data: teams }, { data: teamLeads }, fx, { data: manualSetting }] = await Promise.all([
    supabase
      .from("provider_accounts")
      .select("id, provider, kind, label, created_by, created_at")
      .eq("active", true)
      .order("created_at", { ascending: false }),
    supabase.from("teams").select("id, name").order("name"),
    supabase.from("team_leads").select("id, team_id, email").order("email"),
    getReferenceRate(),
    supabase.from("portal_settings").select("value").eq("key", FX_MANUAL_RATE_KEY).maybeSingle(),
  ]);

  const rows: ProviderAccountRow[] = (accounts ?? []).map((a) => ({
    id: a.id,
    provider: a.provider,
    kind: a.kind,
    label: a.label,
    createdBy: a.created_by ?? "-",
    createdAt: a.created_at,
  }));

  const teamNameById = new Map((teams ?? []).map((t) => [t.id, t.name]));
  const teamLeadRows: TeamLeadRow[] = (teamLeads ?? []).map((tl) => ({
    id: tl.id,
    teamId: tl.team_id,
    teamName: teamNameById.get(tl.team_id) ?? "-",
    email: tl.email,
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={
          <>
            Settings
            <HelpTip text="When a new provider account is added, register it here rather than changing code or configuration. Cost-reporting syncs read this list directly." />
          </>
        }
        subtitle="Manage AI service accounts, keys and division lead access from the browser."
      />

      <ProviderAccountForm />
      <ProviderAccountList rows={rows} />

      <div>
        <h2 className="text-sm font-medium mb-2">
          Division lead access
          <HelpTip text="Addresses registered here can view their own division's usage screens without administrator rights. A separate 'Division Lead' section appears in their sidebar." />
        </h2>
        <TeamLeadList rows={teamLeadRows} teams={(teams ?? []).map((t) => ({ id: t.id, name: t.name }))} />
      </div>

      <div>
        <h2 className="text-sm font-medium mb-2">
          Reference exchange rate (USD → KRW)
          <HelpTip text="Used only where a division's spend has to be shown as a single figure, since one division can pay for APIs in dollars and subscriptions in won. It is never applied to spend totals, month-over-month comparisons or reconciliation." />
        </h2>
        <Card>
          <ExchangeRateCard current={describeFxRate(fx)} manualValue={manualSetting?.value ?? ""} />
        </Card>
      </div>

    </div>
  );
}
