"use client";

import { useRef, useState, useTransition } from "react";
import { addProviderAccount } from "@/app/settings/actions";
import Button from "@/components/ui/Button";
import { PROVIDER_ACCOUNT_KINDS } from "@/lib/provider-account-kinds";

const PROVIDERS = [
  { value: "anthropic", label: "Anthropic" },
  { value: "openai", label: "OpenAI" },
  { value: "openrouter", label: "OpenRouter" },
  { value: "gemini", label: "Gemini (Google)" },
];

export default function ProviderAccountForm() {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form
      ref={formRef}
      action={(formData) =>
        startTransition(async () => {
          setError(null);
          try {
            await addProviderAccount(formData);
            formRef.current?.reset();
          } catch (e) {
            setError(String(e instanceof Error ? e.message : e));
          }
        })
      }
      className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] p-5 flex flex-col gap-4"
    >
      <h2 className="text-sm font-medium">Add an account or key</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
          Provider
          <select
            name="provider"
            required
            defaultValue=""
            className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm"
          >
            <option value="" disabled>
              Select
            </option>
            {PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
          Purpose
          <select
            name="kind"
            required
            defaultValue=""
            className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm"
          >
            <option value="" disabled>
              Select
            </option>
            {PROVIDER_ACCOUNT_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
        Label (so the account is recognisable)
        <input
          name="label"
          required
          placeholder="e.g. Personal account for Jordan Reyes (Growth Marketing)"
          className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
        Key value
        <textarea
          name="secretValue"
          required
          rows={2}
          spellCheck={false}
          placeholder="sk-ant-admin01-… / AIza… / the full service account JSON"
          className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm font-mono resize-y"
        />
        <span className="text-[var(--text-faint)]">
          The report-writing Gemini key is the <span className="font-mono">AIza…</span> value issued from
          Google AI Studio. It is a different key from the service account JSON used for billing lookups.
        </span>
      </label>
      {error && <p className="text-sm text-[var(--alarm)]">{error}</p>}
      <Button type="submit" variant="primary" className="self-start" disabled={isPending}>
        {isPending ? "Saving…" : "Add"}
      </Button>
    </form>
  );
}
