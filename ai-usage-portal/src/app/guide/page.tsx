import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { DEFAULT_GUIDE } from "@/lib/guide-content";
import GuideEditor from "@/components/guide-editor";
import PageHeader from "@/components/ui/PageHeader";
import Card from "@/components/ui/Card";

export const dynamic = "force-dynamic";

export default async function GuidePage() {
  const session = await auth();
  const admin = isAdminEmail(session?.user?.email);

  const supabase = supabaseAdmin();
  const { data } = await supabase
    .from("portal_settings")
    .select("value")
    .eq("key", "ai_tools_guide")
    .maybeSingle();

  const content = data?.value ?? DEFAULT_GUIDE;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="AI Tools Guide"
        subtitle="How to access the AI tools the company uses, and what each one is best for."
      />
      <Card>
        <GuideEditor initialContent={content} isAdmin={admin} />
      </Card>
    </div>
  );
}
