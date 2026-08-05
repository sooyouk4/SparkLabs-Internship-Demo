import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import { supabaseAdmin } from "@/lib/supabase";
import { getUserTeamIds } from "@/lib/user-teams";
import Card from "@/components/ui/Card";

export const dynamic = "force-dynamic";

export default async function ApiKeysPage() {
  const session = await auth();
  const email = session?.user?.email;

  if (isAdminEmail(email)) {
    return (
      <Card className="flex items-center justify-center py-20">
        <p className="text-sm text-[var(--text-faint)]">Choose a division on the left</p>
      </Card>
    );
  }

  const teamIds = await getUserTeamIds(email);

  if (teamIds.length === 1) {
    redirect(`/api-keys/${teamIds[0]}`);
  }

  if (teamIds.length > 1) {
    const supabase = supabaseAdmin();
    const { data: teams } = await supabase.from("teams").select("id, name").in("id", teamIds).order("name");
    return (
      <Card className="flex flex-col gap-3 py-8 px-6">
        <p className="text-sm font-medium">Which division&apos;s keys would you like to see?</p>
        <div className="flex flex-wrap gap-2">
          {(teams ?? []).map((t) => (
            <Link
              key={t.id}
              href={`/api-keys/${t.id}`}
              className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-sm font-medium text-[var(--accent)] hover:bg-[var(--surface-muted)] transition-colors"
            >
              {t.name}
            </Link>
          ))}
        </div>
      </Card>
    );
  }

  return (
    <Card className="flex flex-col items-center gap-3 py-16 px-6 text-center">
      <p className="text-sm text-[var(--text-muted)]">You are not on any projects yet.</p>
      <p className="text-xs text-[var(--text-faint)]">
        API keys are issued per project. Register a project first and, once it is approved, you can copy the key here.
      </p>
      <Link
        href="/projects"
        className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 transition-opacity"
      >
        Go and register a project →
      </Link>
    </Card>
  );
}
