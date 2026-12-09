import type { Metadata } from "next";
import "./globals.css";
import Nav from "@/components/nav";
import AssistantChat from "@/components/assistant-chat";
import ToastRegion from "@/components/toast-region";
import { auth } from "@/auth";
import { isAdminEmail, isExecEmail } from "@/lib/admins";
import { getTeamLeadTeamIds } from "@/lib/team-leads";
import { supabaseAdmin } from "@/lib/supabase";
import { resetDemo } from "@/app/reset-demo-action";

export const metadata: Metadata = {
  title: "AI Usage Portal",
  description: "Company-wide AI and SaaS spend tracking portal",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await auth();

  const supabase = supabaseAdmin();
  const [{ data: teams }, { data: projects }, leadTeamIds] = await Promise.all([
    supabase.from("teams").select("id, name").order("name"),
    supabase.from("projects").select("id, team_id"),
    getTeamLeadTeamIds(session.user.email),
  ]);

  const countByTeam = new Map<string, number>();
  for (const p of projects ?? []) {
    const teamId = p.team_id as string;
    countByTeam.set(teamId, (countByTeam.get(teamId) ?? 0) + 1);
  }
  const projectTeams = (teams ?? []).map((t) => ({
    id: t.id as string,
    name: t.name as string,
    count: countByTeam.get(t.id as string) ?? 0,
  }));
  const usageTeams = (teams ?? []).map((t) => ({ id: t.id as string, name: t.name as string }));
  const leadTeams = (teams ?? [])
    .filter((t) => leadTeamIds.includes(t.id as string))
    .map((t) => ({ id: t.id as string, name: t.name as string }));

  return (
    <html lang="en" className="h-full antialiased">
      <head>
        {/* The two faces that render above the fold. The Inter subsets load on
            demand through their unicode-range, so they are not preloaded. */}
        <link rel="preload" href="/fonts/Geist-Variable.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body className="h-full flex overflow-hidden">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:z-[200] focus:top-3 focus:left-3 focus:rounded-lg focus:bg-[var(--accent)] focus:px-3 focus:py-2 focus:text-[13px] focus:font-medium focus:text-white"
        >
          Skip to content
        </a>
        <Nav
          userEmail={session.user.email}
          userName={session.user.name}
          userRole={session.user.role}
          userDepartment={session.user.department}
          isAdmin={isAdminEmail(session.user.email)}
          isExec={isExecEmail(session.user.email)}
          projectTeams={projectTeams}
          usageTeams={usageTeams}
          leadTeams={leadTeams}
          resetAction={resetDemo}
        />
        {/* On mobile the sidebar is a drawer and takes no horizontal space, but
            the fixed top bar (h-14) still has to be cleared. */}
        <main
          id="main"
          tabIndex={-1}
          className="flex-1 min-w-0 h-full overflow-y-auto px-4 pt-[72px] pb-6 lg:px-8 lg:pt-8 lg:pb-8"
        >
          {children}
        </main>
        <AssistantChat />
        <ToastRegion />
      </body>
    </html>
  );
}
