import { redirect } from "next/navigation";
import Dashboard from "./dashboard";
import { DEFAULT_TENANT_ID, backlogSize, listDashboard, loadActiveKeywords } from "@/lib/store";
import { currentScope } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export default async function Page() {
  const { tenant, needsOnboarding, viewingAs } = await currentScope();

  // A workspace with no settings would render an empty table. Send it to setup.
  if (needsOnboarding) redirect("/onboarding");

  // The keyword chips on each row are recomputed on read, so the active list
  // has to be this workspace's before the rows are built.
  await loadActiveKeywords(tenant.id);

  const [rows, feedRemaining] = await Promise.all([
    listDashboard(tenant.id, { onlyRelevant: true }),
    backlogSize(),
  ]);

  return (
    <Dashboard
      initialRows={rows}
      tenant={{ id: tenant.id, name: tenant.name }}
      // Operator status follows the workspace you belong to, not the one you
      // are looking at — otherwise switching view removes the way back.
      isOperator={!viewingAs || tenant.id === DEFAULT_TENANT_ID}
      viewingAs={viewingAs}
      feedRemaining={feedRemaining}
    />
  );
}
