import { ReactNode } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import HelpTip from "@/components/help-tip";
import PageHeader from "@/components/ui/PageHeader";

export const dynamic = "force-dynamic";

export default async function AdminApiKeysLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/guide");
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={
          <>
            API key management
            <HelpTip text="Issuing, registering and revoking keys happens only here. The staff-facing API key screen allows viewing and copying only." />
          </>
        }
        subtitle="Choose a division in the sidebar to revoke OpenRouter proxy keys, create Anthropic workspaces or OpenAI projects, and register keys."
      />
      {children}
    </div>
  );
}
