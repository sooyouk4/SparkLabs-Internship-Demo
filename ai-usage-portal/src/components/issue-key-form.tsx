"use client";

import { useMemo, useState, useTransition } from "react";
import { issueProxyKey } from "@/app/api-keys/actions";
import HelpTip from "@/components/help-tip";
import Button from "@/components/ui/Button";

type Project = { id: string; name: string; team_id: string };

export default function IssueKeyForm({
  teams,
  projects,
}: {
  teams: { id: string; name: string }[];
  projects: Project[];
}) {
  const [projectId, setProjectId] = useState("");
  const [limit, setLimit] = useState("");
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();

  const teamNameById = useMemo(() => new Map(teams.map((t) => [t.id, t.name])), [teams]);

  async function handleCopyRevealedKey() {
    if (!revealedKey) return;
    try {
      await navigator.clipboard.writeText(revealedKey);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = revealedKey;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function handleIssue() {
    setError(null);
    const project = projects.find((p) => p.id === projectId);
    if (!project) return;
    const teamName = teamNameById.get(project.team_id) ?? "";
    startTransition(async () => {
      try {
        const result = await issueProxyKey(
          project.team_id,
          teamName,
          project.id,
          project.name,
          limit ? Number(limit) : null
        );
        if (result.ok) {
          setRevealedKey(result.fullKey);
          setProjectId("");
        } else {
          setError(result.error);
        }
      } catch (e) {
        setError(String(e instanceof Error ? e.message : e));
      }
    });
  }

  return (
    <div className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] p-5 flex flex-col gap-4">
      <h2 className="text-sm font-medium">
        Issue a proxy key
        <HelpTip text="Choose a project to issue a key scoped to it alone. Because the key belongs to one project, its per-model usage is real data rather than an estimate." />
      </h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-[var(--text-muted)]">Project</span>
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-1.5 min-w-[220px]"
          >
            <option value="" disabled>
              Select a project
            </option>
            {teams.map((t) => {
              const teamProjects = projects.filter((p) => p.team_id === t.id);
              if (teamProjects.length === 0) return null;
              return (
                <optgroup key={t.id} label={t.name}>
                  {teamProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
          {projects.length === 0 && (
            <span className="text-xs text-[var(--alarm)]">
              No projects registered. Register one on the Projects page first.
            </span>
          )}
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-[var(--text-muted)]">
            Monthly limit (USD, optional)
            <HelpTip text="Once this is exceeded, calls on the key are blocked automatically. Leave it blank for no limit — usage is still tracked either way." />
          </span>
          <input
            type="number"
            min={0}
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
            placeholder="Leave blank for no limit"
            className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-1.5 w-40"
          />
        </label>
        <Button type="button" variant="primary" onClick={handleIssue} disabled={isPending || !projectId}>
          {isPending ? "Issuing…" : "Issue"}
        </Button>
      </div>

      {error && <p className="text-sm text-[var(--alarm)]">{error}</p>}

      {revealedKey && (
        <div className="rounded-lg border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-3 flex flex-col gap-2">
          <p className="text-xs text-[var(--accent)]">
            The key has been issued. Copy it now using the button below. Administrators can also copy it
            again later from the copy button beside it in the list.
          </p>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-[var(--text-faint)]">{"•".repeat(24)}</span>
            <Button type="button" variant="secondary" size="sm" onClick={handleCopyRevealedKey}>
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setRevealedKey(null)}>
            Close
          </Button>
        </div>
      )}
    </div>
  );
}
