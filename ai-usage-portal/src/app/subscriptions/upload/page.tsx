import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import PageHeader from "@/components/ui/PageHeader";
import SubscriptionUploadForm from "@/components/subscription-upload-form";

export const dynamic = "force-dynamic";

export default async function SubscriptionUploadPage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/guide");
  }

  const supabase = supabaseAdmin();
  const { data: teams } = await supabase.from("teams").select("id, name").order("name");

  return (
    <div className="flex flex-col gap-6">
      <Link href="/subscriptions" className="text-xs text-[var(--text-faint)] hover:underline w-fit">
        ← Back to subscriptions
      </Link>
      <PageHeader
        title="Upload subscription spreadsheet"
        subtitle="Upload a spreadsheet of card charges and the portal picks out the AI service transactions and classifies them by division."
      />
      <SubscriptionUploadForm teams={(teams ?? []).map((t) => ({ id: t.id, name: t.name }))} />
    </div>
  );
}
