"use client";

import { useState, useTransition } from "react";
import { recordKeyCopy } from "@/app/api-keys/actions";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";

export type ProjectOption = { id: string; name: string };

export default function CopyKeyModal({
  open,
  fullKey,
  projects,
  apiKeyId,
  fixedProjectId,
  fixedProjectName,
  service,
  onClose,
}: {
  open: boolean;
  fullKey: string;
  projects: ProjectOption[];
  apiKeyId: string;
  fixedProjectId?: string | null;
  fixedProjectName?: string | null;
  service?: "Anthropic" | "OpenAI" | "Resend" | "Gemini" | "OpenRouter";
  onClose: () => void;
}) {
  const [projectId, setProjectId] = useState(fixedProjectId ?? "");
  const [purpose, setPurpose] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [isPending, startTransition] = useTransition();

  const isFixed = Boolean(fixedProjectId);

  const [copied, setCopied] = useState(false);

  function handleRecord() {
    setError(null);
    const targetProjectId = fixedProjectId || projectId;
    if (!targetProjectId) {
      setError("Select a project.");
      return;
    }
    if (!purpose.trim()) {
      setError("Enter a purpose.");
      return;
    }
    startTransition(async () => {
      const result = await recordKeyCopy(apiKeyId, targetProjectId, purpose);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDone(true);
    });
  }

  async function handleCopyToClipboard() {
    try {
      await navigator.clipboard.writeText(fullKey);
      setCopied(true);
    } catch {
      setError("Copying to the clipboard failed. Select the value and copy it manually.");
    }
  }

  function handleDownload() {
    const blob = new Blob([fullKey], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "gemini-service-account.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleClose() {
    setProjectId(fixedProjectId ?? "");
    setPurpose("");
    setError(null);
    setDone(false);
    setCopied(false);
    onClose();
  }

  return (
    <Modal open={open} onClose={handleClose} widthClassName="w-[420px]">
      <h3 className="text-sm font-medium">Key copied</h3>

        {done ? (
          <>
            <p className="text-xs text-[var(--text-muted)]">
              This has been recorded on the project&apos;s page. Use the button below to copy the key.
            </p>
            {service === "Gemini" && (
              <p className="text-xs text-[var(--text-muted)] rounded-md bg-[var(--surface-muted)] p-2">
                This is the full JSON of a Gemini service account key. Save it as a <code>.json</code>{" "}
                file using the button below, then either point the{" "}
                <code>GOOGLE_APPLICATION_CREDENTIALS</code> environment variable at that path, or pass the
                path or credential object straight to the Google auth library.
              </p>
            )}
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-[var(--text-faint)] truncate flex-1">{fullKey}</span>
              {service === "Gemini" ? (
                <Button type="button" variant="primary" size="sm" className="shrink-0" onClick={handleDownload}>
                  Download .json
                </Button>
              ) : (
                <Button type="button" variant="primary" size="sm" className="shrink-0" onClick={handleCopyToClipboard}>
                  {copied ? "Copied" : "Copy"}
                </Button>
              )}
            </div>
            {error && <p className="text-xs text-[var(--alarm)]">{error}</p>}
            <Button type="button" variant="ghost" className="self-end" onClick={handleClose}>
              Close
            </Button>
          </>
        ) : (
          <>
            <p className="text-xs text-[var(--text-muted)]">
              Record what you are copying this key for. Administrators use it to understand how keys are
              being used.
            </p>

            {isFixed ? (
              <div className="text-xs text-[var(--text-muted)]">
                Project:{" "}
                <span className="font-medium text-black dark:text-white">{fixedProjectName}</span>{" "}
                (this key only)
              </div>
            ) : (
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                Project
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm"
                >
                  <option value="" disabled>
                    Select a project
                  </option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {projects.length === 0 && (
                  <span className="text-[var(--alarm)]">
                    This division has no registered projects. Register one on the Projects page first.
                  </span>
                )}
              </label>
            )}

            <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
              Purpose
              <textarea
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                required
                rows={2}
                placeholder="e.g. Testing the weekly report automation agent"
                className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm resize-none"
              />
            </label>
            {error && <p className="text-sm text-[var(--alarm)]">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={handleClose}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={handleRecord}
                disabled={isPending || (!isFixed && projects.length === 0)}
              >
                {isPending ? "Checking…" : "OK"}
              </Button>
            </div>
          </>
        )}
    </Modal>
  );
}
