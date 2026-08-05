"use client";

import { useState, useTransition } from "react";
import { fillInDirectApiKey } from "@/app/api-keys/actions";
import CopyButton from "@/components/copy-button";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import { CONSOLE_KEYS_URL, scopeLabel, type ConsoleService } from "@/lib/console-urls";

export type AwaitingKeyRow = {
  id: string;
  service: ConsoleService;
  label: string;
  teamName: string;
  projectName: string | null;
  externalId: string | null;
  createdOn: string;
};

export default function AwaitingKeyCard({ row }: { row: AwaitingKeyRow }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [consoleBlocked, setConsoleBlocked] = useState(false);
  const [isSaving, startSaving] = useTransition();

  function openConsole() {
    setConsoleBlocked(false);
    try {
      const win = window.open(CONSOLE_KEYS_URL[row.service], "_blank", "noopener,noreferrer");
      if (!win) setConsoleBlocked(true);
    } catch {
      setConsoleBlocked(true);
    }
  }

  function handleSave() {
    setError(null);
    if (!value.trim()) {
      setError("Enter the key value.");
      return;
    }
    startSaving(async () => {
      const res = await fillInDirectApiKey(row.id, value);
      if (res.ok) {
        setSaved(true);
        setValue("");
      } else {
        setError(res.error);
      }
    });
  }

  if (saved) return null;

  const scope = scopeLabel(row.service);

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] p-5">
      <div className="flex items-center gap-2 flex-wrap">
        <Badge>{row.teamName}</Badge>
        <span className="font-semibold text-[15px]">{row.projectName ?? row.label}</span>
        <Badge tone="accent">{row.service}</Badge>
        <Badge tone="warning">Awaiting key</Badge>
      </div>
      <p className="text-xs text-[var(--text-faint)] mt-1">
        The {(scope ?? "item").toLowerCase()} has been created — all that is left is to paste in the key issued from the console · created {row.createdOn}
      </p>

      {row.externalId && (
        <div className="mt-3 flex items-center gap-2 flex-wrap text-xs">
          <span className="text-[var(--text-muted)]">{scope} ID</span>
          <code className="font-mono bg-[var(--surface-muted)] rounded px-1.5 py-0.5">{row.externalId}</code>
          <CopyButton value={row.externalId} />
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={openConsole}>
          Open the {row.service} console ↗
        </Button>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          type="password"
          placeholder={row.service === "Anthropic" ? "sk-ant-..." : "sk-..."}
          className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2.5 py-1.5 text-sm w-56 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
        />
        <Button type="button" variant="primary" size="sm" onClick={handleSave} disabled={isSaving}>
          {isSaving ? "Saving…" : "Register key"}
        </Button>
      </div>

      {consoleBlocked && (
        <p className="text-xs text-amber-600 dark:text-amber-400 mt-2">
          Your browser blocked the new tab —{" "}
          <a
            href={CONSOLE_KEYS_URL[row.service]}
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-medium"
          >
            open it here instead ↗
          </a>
        </p>
      )}
      {error && <p className="text-sm text-red-500 mt-2">{error}</p>}
    </div>
  );
}
