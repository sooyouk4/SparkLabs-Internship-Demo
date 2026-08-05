"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { approveProjectAndIssueKey, rejectProject } from "@/app/admin/approvals-actions";
import CopyButton from "@/components/copy-button";
import ConfirmDialog from "@/components/confirm-dialog";
import { ExternalOpenFallback, MultiExternalStepModal, useAutoOpenExternal } from "@/components/external-step-modal";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import { CONSOLE_KEYS_URL, GCP_BILLING_URL } from "@/lib/console-urls";

export type PendingProject = {
  id: string;
  name: string;
  teamId: string;
  teamName: string;
  ownerName: string;
  ownerEmail: string;
  description: string;
  createdAt: string;
  aiAdvisoryNote: string | null;
  wantsOpenRouter: boolean;
  requestedLimitUsd: number | null;
  wantsAnthropic: boolean;
  requestedAnthropicLimitUsd: number | null;
  wantsOpenAi: boolean;
  requestedOpenAiLimitUsd: number | null;
  wantsGemini: boolean;
};

const OPENROUTER_TOPUP_URL = "https://openrouter.ai/settings/credits";
const ANTHROPIC_BILLING_URL = "https://console.anthropic.com/settings/billing";
const OPENAI_BILLING_URL = "https://platform.openai.com/settings/organization/billing/overview";

type InsufficientFunds = { service: string; remainingUsd: number; requestedUsd: number };

export default function PendingApprovalCard({ project }: { project: PendingProject }) {
  const [openRouterLimit, setOpenRouterLimit] = useState(project.requestedLimitUsd?.toString() ?? "");
  const [anthropicLimit, setAnthropicLimit] = useState(project.requestedAnthropicLimitUsd?.toString() ?? "");
  const [openAiLimit, setOpenAiLimit] = useState(project.requestedOpenAiLimitUsd?.toString() ?? "");
  const [error, setError] = useState<string | null>(null);
  const [insufficientFunds, setInsufficientFunds] = useState<InsufficientFunds | null>(null);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [approvedNoKey, setApprovedNoKey] = useState(false);
  const [showApprovedModal, setShowApprovedModal] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [confirmingReject, setConfirmingReject] = useState(false);
  const [showBalanceCheck, setShowBalanceCheck] = useState(false);
  const [showGeminiCheck, setShowGeminiCheck] = useState(false);
  const [isPending, startTransition] = useTransition();

  const balanceAutoOpenBlocked = useAutoOpenExternal(
    showBalanceCheck,
    project.wantsAnthropic ? ANTHROPIC_BILLING_URL : project.wantsOpenAi ? OPENAI_BILLING_URL : null
  );
  const topupAutoOpenBlocked = useAutoOpenExternal(insufficientFunds !== null, OPENROUTER_TOPUP_URL);

  function handleApproveClick() {
    if (project.wantsAnthropic || project.wantsOpenAi) {
      setShowBalanceCheck(true);
      return;
    }
    handleApprove();
  }

  function handleApprove() {
    setError(null);
    setInsufficientFunds(null);
    startTransition(async () => {
      const result = await approveProjectAndIssueKey(project.id, {
        openrouterLimitUsd: project.wantsOpenRouter && openRouterLimit ? Number(openRouterLimit) : null,
        anthropicLimitUsd: project.wantsAnthropic && anthropicLimit ? Number(anthropicLimit) : null,
        openaiLimitUsd: project.wantsOpenAi && openAiLimit ? Number(openAiLimit) : null,
      });
      if (result.ok) {
        if (result.fullKey) setRevealedKey(result.fullKey);
        else setApprovedNoKey(true);
        setShowApprovedModal(true);
        if (project.wantsGemini) setShowGeminiCheck(true);
      } else {
        setError(result.error);
        if (result.insufficientFunds) setInsufficientFunds(result.insufficientFunds);
      }
    });
  }

  function handleReject() {
    startTransition(async () => {
      await rejectProject(project.id);
      setRejected(true);
    });
  }

  if (rejected) return null;

  const done = revealedKey || approvedNoKey;

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] p-5">
      <ConfirmDialog
        open={confirmingReject}
        title="Reject project"
        message={`Reject the project "${project.name}"?`}
        confirmLabel="Reject"
        danger
        onConfirm={() => {
          setConfirmingReject(false);
          handleReject();
        }}
        onCancel={() => setConfirmingReject(false)}
      />
      <div className="flex items-center gap-2 flex-wrap">
        <Badge>{project.teamName}</Badge>
        <span className="font-semibold text-[15px]">{project.name}</span>
      </div>
      <p className="text-xs text-[var(--text-faint)] mt-1">
        Owner: {project.ownerName} · {project.ownerEmail} · registered {new Date(project.createdAt).toLocaleString("en-US")}
      </p>
      <p className="text-sm text-[var(--text-muted)] mt-1.5">{project.description}</p>
      {project.aiAdvisoryNote && (
        <div className="mt-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-faint)] mb-1">
            Advisory note
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">{project.aiAdvisoryNote}</p>
        </div>
      )}

      {done ? (
        <div className="mt-3 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 flex flex-col gap-2">
          {revealedKey ? (
            <>
              <p className="text-xs text-emerald-600 dark:text-emerald-400">
                Approved and an OpenRouter key issued. Pass the key below to the owner — it can be copied again at any time from the API key list.
              </p>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs break-all">{revealedKey}</span>
                <CopyButton value={revealedKey} />
              </div>
            </>
          ) : (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">
              Approved. The requested workspace or project is being created — check the API key management screen.
            </p>
          )}
          {(project.wantsAnthropic || project.wantsOpenAi) && (
            <p className="text-xs text-[var(--text-faint)]">
              Anthropic and OpenAI keys must be issued from their own consoles — follow the &quot;Create&quot; guidance on the API key management screen.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            {project.wantsOpenRouter && (
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                OpenRouter monthly limit (USD)
                <input
                  value={openRouterLimit}
                  onChange={(e) => setOpenRouterLimit(e.target.value)}
                  type="number"
                  min="0"
                  placeholder="Leave blank for no limit"
                  className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-1.5 text-sm w-44"
                />
              </label>
            )}
            {project.wantsAnthropic && (
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                Anthropic monthly limit (USD)
                <input
                  value={anthropicLimit}
                  onChange={(e) => setAnthropicLimit(e.target.value)}
                  type="number"
                  min="0"
                  placeholder="Indicative"
                  className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-1.5 text-sm w-44"
                />
              </label>
            )}
            {project.wantsOpenAi && (
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                OpenAI monthly limit (USD)
                <input
                  value={openAiLimit}
                  onChange={(e) => setOpenAiLimit(e.target.value)}
                  type="number"
                  min="0"
                  placeholder="Indicative"
                  className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-1.5 text-sm w-44"
                />
              </label>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button type="button" variant="primary" onClick={handleApproveClick} disabled={isPending}>
              Approve and issue key
            </Button>
            <Button type="button" variant="danger" onClick={() => setConfirmingReject(true)} disabled={isPending}>
              Reject
            </Button>
          </div>
        </div>
      )}

      <Modal
        open={showApprovedModal}
        onClose={() => setShowApprovedModal(false)}
        dismissible={false}
        borderClassName="border-emerald-500/30"
      >
        <h3 className="text-base font-semibold tracking-[-0.01em] text-emerald-700 dark:text-emerald-400">
          &quot;{project.name}&quot; approved
        </h3>
        <p className="text-sm text-[var(--text-strong)] leading-relaxed">
          {project.wantsAnthropic || project.wantsOpenAi
            ? "Anthropic and OpenAI keys have to be created in their consoles and registered here. Continue on the API key management screen."
            : "The issued key is available on the API key management screen."}
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setShowApprovedModal(false)}>
            Done
          </Button>
          <Link href={`/admin/api-keys/${project.teamId}`}>
            <Button type="button" variant="primary" onClick={() => setShowApprovedModal(false)}>
              Go to register the key →
            </Button>
          </Link>
        </div>
      </Modal>

      <Modal
        open={showBalanceCheck}
        onClose={() => setShowBalanceCheck(false)}
        dismissible={false}
        borderClassName="border-amber-500/30"
      >
        <h3 className="text-base font-semibold tracking-[-0.01em] text-amber-700 dark:text-amber-400">
          Please check the balance first
        </h3>
        <p className="text-sm text-[var(--text-strong)] leading-relaxed">
          Anthropic and OpenAI provide no API for checking the remaining balance, so please confirm it in the console before approving.
        </p>
        <div className="flex flex-col gap-2">
          {project.wantsAnthropic && (
            <ExternalOpenFallback
              url={ANTHROPIC_BILLING_URL}
              label="Check Anthropic balance"
              blocked={balanceAutoOpenBlocked}
            />
          )}
          {project.wantsOpenAi && (
            <ExternalOpenFallback
              url={OPENAI_BILLING_URL}
              label="Check OpenAI balance"
              blocked={balanceAutoOpenBlocked}
            />
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setShowBalanceCheck(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              setShowBalanceCheck(false);
              handleApprove();
            }}
          >
            Checked — continue with approval
          </Button>
        </div>
      </Modal>

      <Modal
        open={insufficientFunds !== null}
        onClose={() => setInsufficientFunds(null)}
        dismissible={false}
        borderClassName="border-amber-500/30"
      >
        {insufficientFunds && (
          <>
            <h3 className="text-base font-semibold tracking-[-0.01em] text-amber-700 dark:text-amber-400">
              Not enough {insufficientFunds.service} credit
            </h3>
            <p className="text-sm text-[var(--text-strong)] leading-relaxed">
              The remaining balance of <span className="font-semibold">${insufficientFunds.remainingUsd.toFixed(2)}</span> is below the requested limit of{" "}
              <span className="font-semibold">${insufficientFunds.requestedUsd.toFixed(2)}</span>.
              Top up the account, then approve again.
            </p>
            <ExternalOpenFallback
              url={OPENROUTER_TOPUP_URL}
              label="Top up OpenRouter"
              blocked={topupAutoOpenBlocked}
            />
            <div className="flex justify-end">
              <Button type="button" variant="primary" onClick={() => setInsufficientFunds(null)}>
                Done
              </Button>
            </div>
          </>
        )}
      </Modal>

      <MultiExternalStepModal
        open={showGeminiCheck}
        steps={[
          { url: CONSOLE_KEYS_URL.Gemini, label: "Issue a key in AI Studio" },
          { url: GCP_BILLING_URL, label: "Check or switch GCP billing account" },
        ]}
        title="Check the billing account before issuing a Gemini key"
        description={`There are only three company billing accounts, so they are shared between projects. Confirm in the GCP console that the account you intend to link to "${project.name}" is connected and funded, then issue the key in AI Studio and register it on the API key management screen.`}
        onDone={() => setShowGeminiCheck(false)}
      />

      {error && !insufficientFunds && <p className="text-sm text-red-500 mt-2">{error}</p>}
    </div>
  );
}
