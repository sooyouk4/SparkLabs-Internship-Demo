import { redirect } from "next/navigation";
import TenantAdmin from "./tenants";
import { PRESETS } from "@/lib/presets";
import { effectiveDocuments } from "@/lib/documents";
import { DEFAULT_TENANT_ID, listTenants } from "@/lib/store";
import { currentScope } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/**
 * Workspace management — operating workspace only.
 *
 * Anyone arriving here from another workspace is sent back to the dashboard.
 * The check has to be on the server: hiding the menu leaves the address open to
 * anyone who knows it. `/api/tenants` checks the same thing independently.
 */
export default async function AdminPage() {
  const { tenant } = await currentScope();
  if (tenant.id !== DEFAULT_TENANT_ID) redirect("/");

  const tenants = await listTenants();

  return (
    <TenantAdmin
      initial={tenants.map((t) => ({
        id: t.id,
        name: t.name,
        status: t.status,
        preset: t.preset,
        sectors: t.sectors,
        // The operating workspace falls back to criteria/company-profile.md, so
        // ask for the document actually in force rather than the stored column —
        // otherwise the row reads "no profile" while screening is using one.
        hasProfile: Boolean(effectiveDocuments(t).profile.trim()),
        hasPlan: Boolean(t.businessPlanMd?.trim()),
        onboardedAt: t.onboardedAt,
        createdAt: t.createdAt,
      }))}
      presets={PRESETS.map((p) => ({ id: p.id, label: p.label }))}
    />
  );
}
