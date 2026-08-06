import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { findStaleKeys } from "@/lib/stale-keys";
import HelpTip from "@/components/help-tip";
import PageHeader from "@/components/ui/PageHeader";
import StaleKeyList from "@/components/stale-key-list";

export const dynamic = "force-dynamic";

export default async function StaleKeysPage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/");
  }

  const keys = await findStaleKeys();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={
          <>
            Stale key cleanup
            <HelpTip text="Finds keys that were issued but nobody uses. A live key is both an exposure risk and a cost risk, so revoking unused ones is the safer option. This screen queries each provider for real usage every time it opens, so it can be slower than the others." />
          </>
        }
        subtitle="Lists keys with no usage record, along with the evidence. Only the keys you select are revoked."
      />
      <StaleKeyList keys={keys} />
    </div>
  );
}
