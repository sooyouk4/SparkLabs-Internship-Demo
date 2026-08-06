"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { createProject } from "@/app/projects/actions";
import Button from "@/components/ui/Button";
import ProjectLinksEditor, { type ProjectLink } from "@/components/project-links-editor";

export default function ProjectForm({
  teams,
  defaultTeamId = "",
}: {
  teams: { id: string; name: string }[];
  defaultTeamId?: string;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [createdName, setCreatedName] = useState<string | null>(null);
  const [links, setLinks] = useState<ProjectLink[]>([]);
  const formRef = useRef<HTMLFormElement>(null);

  if (createdName) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] p-5 flex flex-col gap-3">
        <p className="text-sm text-emerald-600 dark:text-emerald-400">
          &quot;{createdName}&quot; has been registered. Business Support has been notified, and the owner
          will get an email once it is approved. After that you can copy the key from the{" "}
          <Link href="/api-keys" className="font-medium text-[var(--accent)] hover:underline">
            API Keys
          </Link>{" "}
          screen.
        </p>
        <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setCreatedName(null)}>
          Register another project
        </Button>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      action={(formData) =>
        startTransition(async () => {
          setError(null);
          try {
            formData.set("links", JSON.stringify(links.filter((l) => l.url.trim())));
            await createProject(formData);
            setCreatedName(String(formData.get("name") ?? ""));
            formRef.current?.reset();
            setLinks([]);
          } catch (e) {
            setError(String(e instanceof Error ? e.message : e));
          }
        })
      }
      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] p-5 flex flex-col gap-4"
    >
      <h2 className="text-sm font-medium">Register a new project</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
          Division
          <select
            name="teamId"
            required
            defaultValue={defaultTeamId}
            className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm"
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
        <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
          Project name
          <input
            name="name"
            required
            placeholder="e.g. Weekly report automation"
            className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm"
          />
        </label>
      </div>

      <div className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
        Related links (optional, add as many as you need — website, GitHub, Vercel, other)
        <ProjectLinksEditor links={links} onChange={setLinks} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
          Owner name
          <input
            name="ownerName"
            required
            placeholder="e.g. Mina Lee"
            className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
          Owner email
          <input
            name="ownerEmail"
            type="email"
            required
            placeholder="name@example.test"
            className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
        What does this project do, roughly?
        <textarea
          name="description"
          required
          rows={2}
          placeholder="e.g. An agent that gathers weekly metrics and drafts the report"
          className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm resize-none"
        />
      </label>

      <div className="flex flex-col gap-2">
        <span className="text-xs text-[var(--text-muted)]">
          Keys you need (choose as many as apply) — if you are unsure, leave the default ({" "}
          <span className="font-medium">OpenRouter</span> ) selected
        </span>
        <div className="flex flex-col gap-2">
          <ServiceRequestRow
            name="openrouter"
            label="OpenRouter proxy key"
            hint="Calling several models directly from code — the usual choice"
            defaultChecked
          />
          <ServiceRequestRow
            name="anthropic"
            label="Anthropic direct API key"
            hint="When you need to call the Claude API on the company account directly"
          />
          <ServiceRequestRow
            name="openai"
            label="OpenAI direct API key"
            hint="When you need to call the GPT API on the company account directly"
          />
          <ServiceRequestRow
            name="gemini"
            label="Gemini key"
            hint="When you need to call the Google Gemini API on the company account directly"
            showLimit={false}
          />
          <ServiceRequestRow
            name="resend"
            label="Resend key"
            hint="When this project needs to send email itself"
            showLimit={false}
          />
        </div>
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <Button type="submit" variant="primary" className="self-start" disabled={isPending}>
        {isPending ? "Registering…" : "Register"}
      </Button>
    </form>
  );
}

const RECOMMENDED_LIMIT_USD = 20;

function ServiceRequestRow({
  name,
  label,
  hint,
  defaultChecked = false,
  showLimit = true,
}: {
  name: string;
  label: string;
  hint: string;
  defaultChecked?: boolean;
  showLimit?: boolean;
}) {
  const [checked, setChecked] = useState(defaultChecked);
  return (
    <div className="flex items-center gap-3 rounded-lg border border-[var(--border-strong)] px-3 py-2">
      <label className="flex items-center gap-2 text-sm flex-1 min-w-0 cursor-pointer">
        <input
          type="checkbox"
          name={`wants_${name}`}
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
          className="accent-[var(--accent)]"
        />
        <span className="flex flex-col">
          <span className="font-medium">{label}</span>
          <span className="text-xs text-[var(--text-faint)]">{hint}</span>
        </span>
      </label>
      {showLimit && (
        <label className="flex flex-col gap-0.5 shrink-0">
          <input
            name={`${name}_limit_usd`}
            type="number"
            min="0"
            disabled={!checked}
            defaultValue={RECOMMENDED_LIMIT_USD}
            className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-2 py-1.5 text-sm w-36 disabled:opacity-30"
          />
          <span className="text-[10px] text-black/35 dark:text-white/35">Monthly limit $ · suggested {RECOMMENDED_LIMIT_USD}</span>
        </label>
      )}
    </div>
  );
}
