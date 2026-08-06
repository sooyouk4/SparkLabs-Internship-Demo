"use client";

import { useState, useTransition } from "react";
import {
  approveAdditionalKey,
  dismissAdditionalKeyRequest,
  type AdditionalKeyService,
} from "@/app/admin/approvals-actions";
import CopyButton from "@/components/copy-button";
import ConfirmDialog from "@/components/confirm-dialog";
import ExternalStepModal, { MultiExternalStepModal } from "@/components/external-step-modal";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import { CONSOLE_KEYS_URL, GCP_BILLING_URL } from "@/lib/console-urls";

export type AdditionalKeyRequest = {
  projectId: string;
  projectName: string;
  teamName: string;
  service: AdditionalKeyService;
  requestedLimitUsd: number | null;
  isReissue: boolean;
};

const AUTO_ISSUES_KEY: Record<AdditionalKeyService, boolean> = {
  OpenRouter: true,
  Anthropic: false,
  OpenAI: false,
  Gemini: false,
  Resend: false,
};

function nextStepText(service: AdditionalKeyService): string {
  if (service === "OpenRouter") return "Approving this issues the proxy key immediately.";
  if (service === "Anthropic") return "Approving this creates the workspace. Issue the key itself in the console and register it here.";
  if (service === "OpenAI") return "Approving this creates the project. Issue the key itself in the console and register it here.";
  return "This service cannot be provisioned automatically. Register the console key on the API key management screen.";
}

export default function AdditionalKeyRequestCard({ request }: { request: AdditionalKeyRequest }) {
  const [limit, setLimit] = useState(request.requestedLimitUsd?.toString() ?? "");
  const [error, setError] = useState<string | null>(null);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [confirmingDismiss, setConfirmingDismiss] = useState(false);
  const [showConsoleStep, setShowConsoleStep] = useState(false);
  const [isPending, startTransition] = useTransition();

  const consoleUrl = request.service === "OpenRouter" ? null : CONSOLE_KEYS_URL[request.service];

  function handleApprove() {
    setError(null);
    startTransition(async () => {
      const res = await approveAdditionalKey(
        request.projectId,
        request.service,
        request.service === "OpenRouter" && limit ? Number(limit) : null
      );
      if (res.ok) {
        if (res.fullKey) setRevealedKey(res.fullKey);
        setDone(true);
        if (consoleUrl) setShowConsoleStep(true);
      } else {
        setError(res.error);
      }
    });
  }

  function handleDismiss() {
    startTransition(async () => {
      await dismissAdditionalKeyRequest(request.projectId, request.service);
      setDismissed(true);
    });
  }

  if (dismissed) return null;

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] p-5">
      {consoleUrl && request.service === "Gemini" ? (
        <MultiExternalStepModal
          open={showConsoleStep}
          steps={[
            { url: consoleUrl, label: "Issue a key in AI Studio" },
            { url: GCP_BILLING_URL, label: "Check or switch GCP billing account" },
          ]}
          title="Check the billing account before issuing a Gemini key"
          description={`There are only three company billing accounts, so they are shared between projects. Confirm in the GCP console that the account you intend to link to "${request.projectName}" is connected and funded, then issue the key in AI Studio and register it here.`}
          onDone={() => setShowConsoleStep(false)}
        />
      ) : (
        consoleUrl && (
          <ExternalStepModal
            open={showConsoleStep}
            url={consoleUrl}
            title={`Issue the key in the ${request.service} console`}
            description={`Issue the ${request.service} key for "${request.projectName}" in the console, then register it on the API key management screen to finish.`}
            linkLabel={`Open the ${request.service} console`}
            onDone={() => setShowConsoleStep(false)}
          />
        )
      )}

      <ConfirmDialog
        open={confirmingDismiss}
        title="Reject request"
        message={
          <>
            Reject the {request.service} key request for &quot;{request.projectName}&quot;?
          </>
        }
        confirmLabel="Reject"
        danger
        onConfirm={() => {
          setConfirmingDismiss(false);
          handleDismiss();
        }}
        onCancel={() => setConfirmingDismiss(false)}
      />

      <div className="flex items-center gap-2 flex-wrap">
        <Badge>{request.teamName}</Badge>
        <span className="font-semibold text-[15px]">{request.projectName}</span>
        <Badge tone="accent">{request.service}</Badge>
        {request.isReissue && <Badge tone="warning">Reissue</Badge>}
      </div>
      <p className="text-xs text-[var(--text-faint)] mt-1">
        {request.isReissue
          ? "The previous key was revoked or disabled, so a replacement is needed."
          : "An already-approved project has requested an additional key for this service."}
      </p>
      <p className="text-xs text-[var(--text-muted)] mt-1.5">{nextStepText(request.service)}</p>

      {done ? (
        <div className="mt-3">
          {revealedKey ? (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 flex flex-col gap-2">
              <p className="text-xs text-emerald-600 dark:text-emerald-400">
                The key has been issued. Copy it now — you can also copy it again later from the &quot;API Keys&quot; screen.
              </p>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-[var(--text-faint)]">{"•".repeat(24)}</span>
                <CopyButton value={revealedKey} />
              </div>
            </div>
          ) : (
            <p className="text-sm text-emerald-600 dark:text-emerald-400">
              Done. {AUTO_ISSUES_KEY[request.service] ? "" : "Finish by registering the key on the API key management screen."}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {request.service === "OpenRouter" && (
            <label className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              Monthly limit (USD)
              <input
                type="number"
                min={0}
                value={limit}
                onChange={(e) => setLimit(e.target.value)}
                placeholder="No limit"
                className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1 text-sm w-24 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
              />
            </label>
          )}
          <Button type="button" variant="primary" size="sm" onClick={handleApprove} disabled={isPending}>
            {isPending ? "Working…" : "Approve and issue"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setConfirmingDismiss(true)}
            disabled={isPending}
          >
            Reject
          </Button>
        </div>
      )}

      {error && <p className="text-sm text-red-500 mt-2">{error}</p>}
    </div>
  );
}
