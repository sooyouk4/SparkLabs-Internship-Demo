import { redirect } from "next/navigation";
import Link from "next/link";
import type { ReactNode } from "react";
import { auth } from "@/auth";
import { isAdminEmail } from "@/lib/admins";
import PageHeader from "@/components/ui/PageHeader";
import ClaudeUsageUploadForm from "@/components/claude-usage-upload-form";
import ClaudeCodeActivityUploadForm from "@/components/claude-code-activity-upload-form";
import MemberAnalyticsUploadForm from "@/components/member-analytics-upload-form";

export const dynamic = "force-dynamic";

function UploadStep({
  step,
  title,
  what,
  note,
  downloadHref,
  children,
}: {
  step: number;
  title: string;
  what: string;
  note?: ReactNode;
  downloadHref: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 pt-6 first:pt-0 border-t first:border-t-0 border-[var(--border)]">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-medium text-[var(--text-strong)]">
            <span className="flex items-center justify-center w-5 h-5 rounded-full bg-[var(--accent-soft)] text-[11px] font-semibold text-[var(--accent)] tabular-nums">
              {step}
            </span>
            {title}
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-1.5 leading-relaxed max-w-2xl">{what}</p>
          {note && <p className="text-xs text-[var(--text-faint)] mt-1 leading-relaxed max-w-2xl">{note}</p>}
        </div>
        <Link
          href={downloadHref}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-[var(--surface)] text-[var(--text-strong)] border border-[var(--border-strong)] hover:bg-[var(--surface-muted)] transition-colors duration-150"
        >
          Go and download it
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M7 17L17 7M17 7H8M17 7v9" />
          </svg>
        </Link>
      </div>
      {children}
    </section>
  );
}

export default async function ClaudeUsageUploadPage() {
  const session = await auth();
  if (!isAdminEmail(session?.user?.email)) {
    redirect("/guide");
  }

  return (
    <div className="flex flex-col gap-7">
      <Link href="/usage/claude" className="text-xs text-[var(--text-faint)] hover:underline w-fit">
        ← Back to usage
      </Link>
      <PageHeader
        title="Upload usage report"
        subtitle="Download these three reports and upload them to populate the usage screens. Each item's download link opens in a new tab."
      />

      <UploadStep
        step={1}
        title="Token usage"
        what="A record of tokens spent on calls made with API keys. Uploading it populates the per-model, per-day token charts on the Anthropic API screen."
        note="Choose a period on the Usage screen and export it as CSV. Re-uploading the same month replaces what was there before."
        downloadHref="https://platform.claude.com/usage"
      >
        <ClaudeUsageUploadForm />
      </UploadStep>

      <UploadStep
        step={2}
        title="Claude Code activity report"
        what="How much code the team produced with Claude Code — coding sessions, pull request counts and similar activity. It feeds the Coding activity and Time saved figures on the Claude screen."
        note="This one cannot be synced automatically: the API is only available on the Enterprise plan, so on our plan it has to be exported and uploaded by hand."
        downloadHref="https://claude.ai/analytics/claude-code"
      >
        <ClaudeCodeActivityUploadForm />
      </UploadStep>

      <UploadStep
        step={3}
        title="Usage by member"
        what="Per-person conversation and coding session counts. Anyone holding a seat they have never used shows up plainly, which makes seat cleanup straightforward."
        note="Export the member list as CSV from the right of the screen (members-analytics-….csv). The month is taken from the period in the filename."
        downloadHref="https://claude.ai/analytics/cowork"
      >
        <MemberAnalyticsUploadForm />
      </UploadStep>
    </div>
  );
}
