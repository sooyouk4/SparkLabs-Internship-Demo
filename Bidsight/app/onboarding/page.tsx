import { redirect } from "next/navigation";
import OnboardingWizard from "./wizard";
import { PRESETS } from "@/lib/presets";
import { currentScope } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/**
 * Setup.
 *
 * A workspace that has already finished is sent away. Saving again here would
 * overwrite a rubric in active use with a fresh draft — `/settings` is the place
 * to change it.
 */
export default async function OnboardingPage() {
  const { tenant, needsOnboarding } = await currentScope();
  if (!needsOnboarding) redirect("/settings");

  return (
    <OnboardingWizard
      tenant={{
        id: tenant.id,
        name: tenant.name,
        status: tenant.status,
        preset: tenant.preset,
        profileMd: tenant.profileMd,
        criteriaMd: tenant.criteriaMd,
      }}
      presets={PRESETS.map((p) => ({
        id: p.id,
        label: p.label,
        hint: p.hint,
        avoidTypes: p.avoidTypes,
        keywords: p.keywords.map((k) => k.term),
      }))}
    />
  );
}
