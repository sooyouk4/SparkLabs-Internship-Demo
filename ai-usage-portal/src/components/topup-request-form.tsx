"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { submitTopupRequest } from "@/app/topup-requests/actions";
import Button from "@/components/ui/Button";

type Project = { id: string; name: string; team_id: string };

export default function TopupRequestForm({
  teams,
  projects,
}: {
  teams: { id: string; name: string }[];
  projects: Project[];
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [teamId, setTeamId] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const teamProjects = useMemo(() => projects.filter((p) => p.team_id === teamId), [projects, teamId]);

  return (
    <form
      ref={formRef}
      action={(formData) =>
        startTransition(async () => {
          setError(null);
          try {
            await submitTopupRequest(formData);
            formRef.current?.reset();
            setTeamId("");
          } catch (e) {
            setError(String(e instanceof Error ? e.message : e));
          }
        })
      }
      className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] p-5 flex flex-col gap-4"
    >
      <h2 className="text-sm font-medium">New request</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
          Name
          <input
            name="requesterName"
            required
            className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm text-[var(--text-strong)]"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
          Division
          <select
            name="teamId"
            required
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
            className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm text-[var(--text-strong)]"
          >
            <option value="" disabled>
              Select a division
            </option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
        Related project
        <select
          name="projectId"
          required
          disabled={!teamId}
          defaultValue=""
          className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm text-[var(--text-strong)] disabled:opacity-40"
        >
          <option value="" disabled>
            {teamId ? "Select a project" : "Select a division first"}
          </option>
          {teamProjects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {teamId && teamProjects.length === 0 && (
          <span className="text-[var(--text-faint)]">
            This division has no registered projects.{" "}
            <Link href="/projects" className="text-[var(--accent)] hover:underline font-medium">
              Register a project first
            </Link>
          </span>
        )}
      </label>

      <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
        Reason
        <textarea
          name="reason"
          required
          rows={2}
          placeholder="Describe specifically what it will be used for"
          className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm text-[var(--text-strong)] resize-none"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)] max-w-[200px]">
        Amount requested (USD, optional)
        <input
          name="requestedAmount"
          type="number"
          min="0"
          step="0.01"
          className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm text-[var(--text-strong)]"
        />
      </label>

      {error && <p className="text-sm text-[var(--alarm)]">{error}</p>}

      <Button type="submit" variant="primary" className="self-start" disabled={isPending}>
        {isPending ? "Submitting…" : "Submit request"}
      </Button>
    </form>
  );
}
