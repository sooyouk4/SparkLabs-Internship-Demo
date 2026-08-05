"use client";

import { useState, useTransition } from "react";
import { registerExistingScope } from "@/app/api-keys/actions";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";

export type UnregisteredScope = {
  service: "Anthropic" | "OpenAI";
  externalId: string;
  name: string;
};

export type ScopeTarget = { id: string; name: string };
export type ScopeProject = { id: string; name: string; teamId: string };

export default function UnregisteredScopeList({
  scopes,
  teams,
  projects,
}: {
  scopes: UnregisteredScope[];
  teams: ScopeTarget[];
  projects: ScopeProject[];
}) {
  const [done, setDone] = useState<Set<string>>(new Set());
  const remaining = scopes.filter((s) => !done.has(s.externalId));

  if (scopes.length === 0) return null;

  return (
    <Card tone="warning" padded={false}>
      <div className="px-4 pt-4 pb-3">
        <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text-strong)]">
          Workspaces and projects not registered in the portal ({remaining.length})
        </h2>
        <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
          These exist in the provider console but not here. Until they are registered their spend cannot be
          attributed to a division — it counts towards the account total with no way to tell whose it is.
        </p>
      </div>
      <div className="border-t border-[var(--border)]">
        {remaining.map((s) => (
          <ScopeRow
            key={`${s.service}-${s.externalId}`}
            scope={s}
            teams={teams}
            projects={projects}
            onDone={() => setDone((prev) => new Set(prev).add(s.externalId))}
          />
        ))}
        {remaining.length === 0 && (
          <p className="px-4 py-4 text-sm text-[var(--text-muted)]">Everything is registered.</p>
        )}
      </div>
    </Card>
  );
}

function ScopeRow({
  scope,
  teams,
  projects,
  onDone,
}: {
  scope: UnregisteredScope;
  teams: ScopeTarget[];
  projects: ScopeProject[];
  onDone: () => void;
}) {
  const [teamId, setTeamId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();

  const teamProjects = projects.filter((p) => p.teamId === teamId);

  function handleRegister() {
    setError(null);
    if (!teamId) {
      setError("Select a division.");
      return;
    }
    startSaving(async () => {
      const res = await registerExistingScope({
        service: scope.service,
        externalId: scope.externalId,
        name: scope.name,
        teamId,
        projectId: projectId || null,
      });
      if (res.ok) onDone();
      else setError(res.error);
    });
  }

  return (
    <div className="px-4 py-3 border-b border-[var(--border)] last:border-0 flex flex-wrap items-center gap-2">
      <Badge tone="accent">{scope.service}</Badge>
      <span className="font-medium text-sm text-[var(--text-strong)] truncate max-w-[220px]" title={scope.name}>
        {scope.name}
      </span>
      <code className="font-mono text-[11px] text-[var(--text-faint)] truncate max-w-[180px]" title={scope.externalId}>
        {scope.externalId}
      </code>

      <div className="flex flex-wrap items-center gap-2 ml-auto">
        <select
          value={teamId}
          onChange={(e) => {
            setTeamId(e.target.value);
            setProjectId("");
          }}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1.5 text-sm w-44 focus:outline-none focus:border-[var(--accent)]"
        >
          <option value="">Select a division</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>

        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          disabled={!teamId}
          className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1.5 text-sm w-44 focus:outline-none focus:border-[var(--accent)] disabled:opacity-45"
        >
          <option value="">(Division-wide)</option>
          {teamProjects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <Button type="button" variant="primary" size="sm" onClick={handleRegister} disabled={isSaving}>
          {isSaving ? "Registering…" : "Register"}
        </Button>
      </div>

      {error && <p className="w-full text-xs text-red-500">{error}</p>}
    </div>
  );
}
