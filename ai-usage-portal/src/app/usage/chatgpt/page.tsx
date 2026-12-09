import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { formatKrw, SUBSCRIPTION_SECTION_TABS } from "@/lib/usage-view";
import UsageSectionTabs from "@/components/usage-section-tabs";
import { UsageSection, EmptyBlock } from "@/components/usage-section";
import PageHeader from "@/components/ui/PageHeader";
import StatCard from "@/components/ui/StatCard";
import FigureStrip from "@/components/ui/FigureStrip";

export const dynamic = "force-dynamic";

export default async function ChatGptUsagePage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/guide");
  }

  const supabase = supabaseAdmin();
  const { data: subscriptionRows } = await supabase.from("subscriptions").select("name, monthly_cost_krw");

  const chatgptSubscriptions = (subscriptionRows ?? []).filter((s) =>
    ["chatgpt", "openai"].some((kw) => s.name?.toLowerCase().includes(kw))
  );
  const subscriptionCostKrw = chatgptSubscriptions.reduce((sum, s) => sum + Number(s.monthly_cost_krw ?? 0), 0);

  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="ChatGPT" subtitle="Subscription cost, from corporate card records." />
      <UsageSectionTabs items={SUBSCRIPTION_SECTION_TABS} />

      <FigureStrip columns={2}>
        <StatCard
          label="Subscription cost"
          value={subscriptionCostKrw > 0 ? formatKrw(subscriptionCostKrw) : "-"}
          sub="Corporate card, flat monthly rate"
        />
        <StatCard
          label="Registered subscriptions"
          value={chatgptSubscriptions.length > 0 ? <>{chatgptSubscriptions.length}</> : "-"}
          sub={
            chatgptSubscriptions.length > 0
              ? chatgptSubscriptions.map((s) => s.name).join(", ")
              : "Register it on the Subscriptions screen to fill in the amount"
          }
        />
      </FigureStrip>

      <UsageSection title="Usage" hint="Who is using it, and how much">
        <EmptyBlock
          what="usage data that can be retrieved"
          how={
            <>
              ChatGPT Team and Enterprise offer neither an API nor a downloadable report for per-person
              usage. API usage on the same account is metered separately — see{" "}
              <Link href="/usage/openai" className="font-medium text-[var(--accent)] hover:underline">
                OpenAI API
              </Link>{" "}
              {" "}for that.
            </>
          }
        />
      </UsageSection>
    </div>
  );
}
