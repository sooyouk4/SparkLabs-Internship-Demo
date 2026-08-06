"use client";

import { useState, useTransition, type ReactNode } from "react";
import { revokeKeysBulk } from "@/app/api-keys/actions";
import type { StaleKey } from "@/lib/stale-keys";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Card from "@/components/ui/Card";
import ConfirmDialog from "@/components/confirm-dialog";

function formatDate(iso: string | null) {
  return iso ? iso.slice(0, 10) : "-";
}

export default function StaleKeyList({ keys }: { keys: StaleKey[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<ReactNode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const high = keys.filter((k) => k.confidence === "high");
  const low = keys.filter((k) => k.confidence === "low");

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleRevoke() {
    setConfirming(false);
    setError(null);
    setResult(null);
    const ids = [...selected];
    startTransition(async () => {
      const res = await revokeKeysBulk(ids);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSelected(new Set());
      setResult(
        res.failed.length === 0 ? (
          <>Revoked {res.revoked} keys.</>
        ) : (
          <>
            Revoked {res.revoked} keys; {res.failed.length} failed: {res.failed.map((f) => f.error).join(" / ")}
          </>
        )
      );
    });
  }

  function section(title: string, note: string, rows: StaleKey[]) {
    if (rows.length === 0) return null;
    return (
      <div className="flex flex-col gap-2">
        <div>
          <h2 className="text-sm font-medium">
            {title} <span className="text-[var(--text-faint)] tabular-nums">{rows.length}</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-1">{note}</p>
        </div>
        <Card padded={false}>
          <ul className="divide-y divide-[var(--border)]">
            {rows.map((k) => (
              <li key={k.id} className="flex items-start gap-3 px-4 py-3">
                <input
                  type="checkbox"
                  checked={selected.has(k.id)}
                  onChange={() => toggle(k.id)}
                  aria-label={`Select ${k.label}`}
                  className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium text-[var(--text-strong)] truncate">{k.label}</span>
                    <Badge>{k.service}</Badge>
                    <Badge tone="neutral">{k.teamName}</Badge>
                    {k.projectName && <span className="text-xs text-[var(--text-faint)]">{k.projectName}</span>}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-1">{k.reason}</p>
                  <p className="text-[11px] text-[var(--text-faint)] mt-1 tabular-nums">
                    Registered {formatDate(k.createdOn)} · last copied {formatDate(k.lastCopiedAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <ConfirmDialog
        open={confirming}
        title="Revoke selected keys"
        message={
          <>
            This will revoke {selected.size} keys. OpenRouter keys are invalidated at the provider immediately and cannot be restored. Continue?
          </>
        }
        confirmLabel="Revoke"
        danger
        onConfirm={handleRevoke}
        onCancel={() => setConfirming(false)}
      />

      {keys.length === 0 ? (
        <Card>
          <p className="text-sm text-[var(--text-faint)]">There is nothing to clean up.</p>
        </Card>
      ) : (
        <>
          {section(
            "Keys clearly not in use",
            "Keys whose usage has been checked directly, or whose project was rejected or left unfinished.",
            high
          )}
          {section(
            "Keys needing review",
            "Spend is $0 this month, but OpenAI and Anthropic do not report when a key was last used, so this is circumstantial. Check with the owner before revoking.",
            low
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={() => setConfirming(true)}
              disabled={selected.size === 0 || isPending}
            >
              {isPending ? "Revoking…" : <>Revoke {selected.size} selected</>}
            </Button>
            {result && <span className="text-xs text-emerald-600 dark:text-emerald-400">{result}</span>}
            {error && <span className="text-xs text-red-500">{error}</span>}
          </div>
        </>
      )}
    </div>
  );
}
