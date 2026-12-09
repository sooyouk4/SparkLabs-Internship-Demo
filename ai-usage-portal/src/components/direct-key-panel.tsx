"use client";

import { useRef, useState, useTransition } from "react";
import {
  createAnthropicTeamWorkspace,
  createOpenAITeamProject,
  registerDirectApiKey,
  fillInDirectApiKey,
  updateDirectApiKeyExternalId,
  updateDirectApiKeyLabel,
  revokeDirectApiKey,
} from "@/app/api-keys/actions";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import ConfirmDialog from "@/components/confirm-dialog";
import ExternalStepModal from "@/components/external-step-modal";
import CopyKeyModal, { type ProjectOption } from "@/components/copy-key-modal";
import { CONSOLE_KEYS_URL, CONSOLE_SCOPES_URL, scopeLabel } from "@/lib/console-urls";

export type DirectKeyRow = {
  id: string;
  service: "Anthropic" | "OpenAI" | "Resend" | "Gemini";
  label: string;
  maskedKey: string | null;
  fullKey: string | null;
  externalId: string | null;
  projectId: string | null;
  projectName: string | null;
  status: "active" | "awaiting_key" | "revoked";
  isEmergency: boolean;
  createdBy: string;
  createdOn: string;
};

const statusLabel: Record<DirectKeyRow["status"], string> = {
  active: "Active",
  awaiting_key: "Awaiting key",
  revoked: "Revoked",
};

function acceptsJsonKey(service: DirectKeyRow["service"]) {
  return service === "Gemini";
}

function hasAutoCreate(service: DirectKeyRow["service"]) {
  return service === "Anthropic" || service === "OpenAI";
}

export default function DirectKeyPanel({
  teamId,
  teamName,
  isAdmin,
  rows,
  service,
  projects,
  autoCreateCandidates,
}: {
  teamId: string;
  teamName: string;
  isAdmin: boolean;
  rows: DirectKeyRow[];
  service: "Anthropic" | "OpenAI" | "Resend" | "Gemini";
  projects: ProjectOption[];
  autoCreateCandidates: ProjectOption[];
}) {
  const rowsForService = rows.filter((r) => r.service === service);
  const projectIdsWithKey = new Set(rowsForService.filter((r) => r.status !== "revoked").map((r) => r.projectId));
  const projectsMissingKey = autoCreateCandidates.filter((p) => !projectIdsWithKey.has(p.id));

  const [copyTarget, setCopyTarget] = useState<DirectKeyRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creatingForProjectId, setCreatingForProjectId] = useState<string | null>(null);
  const [justCreatedProjectId, setJustCreatedProjectId] = useState<string | null>(null);
  const [isCreating, startCreating] = useTransition();
  const [fillingId, setFillingId] = useState<string | null>(null);
  const [fillAutoOpenBlocked, setFillAutoOpenBlocked] = useState(false);
  const [fillValue, setFillValue] = useState("");
  const [isFilling, startFilling] = useTransition();
  const [editingExternalIdRowId, setEditingExternalIdRowId] = useState<string | null>(null);
  const [externalIdValue, setExternalIdValue] = useState("");
  const [isUpdatingExternalId, startUpdatingExternalId] = useTransition();
  const [editingLabelRowId, setEditingLabelRowId] = useState<string | null>(null);
  const [labelValue, setLabelValue] = useState("");
  const [isUpdatingLabel, startUpdatingLabel] = useTransition();
  const [pendingRevokeId, setPendingRevokeId] = useState<string | null>(null);
  const [isRevoking, startRevoking] = useTransition();
  const [showRevokedNotice, setShowRevokedNotice] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [isEmergencyKey, setIsEmergencyKey] = useState(false);

  const projectRef = useRef<HTMLSelectElement>(null);
  const labelRef = useRef<HTMLInputElement>(null);
  const externalIdRef = useRef<HTMLInputElement>(null);
  const keyRef = useRef<HTMLTextAreaElement>(null);
  const [isAdding, startAdding] = useTransition();

  const workspacesUrl = CONSOLE_SCOPES_URL[service];

  function handleCreate(projectId: string, projectName: string) {
    setError(null);
    setCreatingForProjectId(projectId);
    startCreating(async () => {
      const res =
        service === "Anthropic"
          ? await createAnthropicTeamWorkspace(teamId, projectId, projectName)
          : await createOpenAITeamProject(teamId, projectId, projectName);
      setCreatingForProjectId(null);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setJustCreatedProjectId(projectId);
    });
  }

  function handleStartFilling(id: string) {
    setFillingId(id);
    setFillAutoOpenBlocked(false);
    try {
      const win = window.open(CONSOLE_KEYS_URL[service], "_blank", "noopener,noreferrer");
      if (!win) setFillAutoOpenBlocked(true);
    } catch {
      setFillAutoOpenBlocked(true);
    }
  }

  function handleFill(id: string) {
    setError(null);
    startFilling(async () => {
      const res = await fillInDirectApiKey(id, fillValue);
      if (res.ok) {
        setFillingId(null);
        setFillValue("");
      } else {
        setError(res.error);
      }
    });
  }

  function handleUpdateLabel(id: string) {
    setError(null);
    startUpdatingLabel(async () => {
      const res = await updateDirectApiKeyLabel(id, labelValue);
      if (res.ok) {
        setEditingLabelRowId(null);
        setLabelValue("");
      } else {
        setError(res.error);
      }
    });
  }

  function handleUpdateExternalId(id: string) {
    setError(null);
    startUpdatingExternalId(async () => {
      const res = await updateDirectApiKeyExternalId(id, externalIdValue);
      if (res.ok) {
        setEditingExternalIdRowId(null);
        setExternalIdValue("");
      } else {
        setError(res.error);
      }
    });
  }

  function handleAdd() {
    setError(null);
    const projectId = isEmergencyKey ? null : projectRef.current?.value || null;
    const label = labelRef.current?.value ?? "";
    const externalId = externalIdRef.current?.value ?? "";
    const key = keyRef.current?.value ?? "";
    startAdding(async () => {
      const res = await registerDirectApiKey(teamId, service, label, externalId, key, projectId, isEmergencyKey);
      if (res.ok) {
        setShowAddForm(false);
        setIsEmergencyKey(false);
        if (labelRef.current) labelRef.current.value = "";
        if (externalIdRef.current) externalIdRef.current.value = "";
        if (keyRef.current) keyRef.current.value = "";
      } else {
        setError(res.error);
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {copyTarget?.fullKey && (
        <CopyKeyModal
          open
          apiKeyId={copyTarget.id}
          fullKey={copyTarget.fullKey}
          projects={projects}
          service={service}
          onClose={() => setCopyTarget(null)}
        />
      )}

      <ConfirmDialog
        open={pendingRevokeId !== null}
        title="Revoke key"
        message="Revoke this key? Disabling it in the provider console is a separate step you will need to carry out there."
        confirmLabel="Revoke"
        danger
        onConfirm={() => {
          const id = pendingRevokeId;
          setPendingRevokeId(null);
          if (id)
            startRevoking(async () => {
              await revokeDirectApiKey(id);
              setShowRevokedNotice(true);
            });
        }}
        onCancel={() => setPendingRevokeId(null)}
      />

      <ExternalStepModal
        open={justCreatedProjectId !== null}
        url={workspacesUrl}
        title={`${scopeLabel(service) ?? "Item"} created`}
        description={`Open the ${service} console, find the ${(scopeLabel(service) ?? "item").toLowerCase()} that was just created, issue a key there, then paste it back here using "Register key".`}
        linkLabel={`Open ${service} console`}
        onDone={() => setJustCreatedProjectId(null)}
      />

      <ConfirmDialog
        open={showRevokedNotice}
        title="Revoked in the portal only"
        message={
          <>
            This only marks the key as &apos;Revoked&apos; in the list. To actually block it, disable it in the
            {service} console yourself or ask Business Support to do so.
          </>
        }
        confirmLabel="OK"
        hideCancel
        onConfirm={() => setShowRevokedNotice(false)}
        onCancel={() => setShowRevokedNotice(false)}
      />

      <p className="text-xs text-[var(--text-faint)]">
        {service} does not allow keys to be issued through its API — only from the console — so an
        administrator creates the key there and registers it here for the division to copy.
        {hasAutoCreate(service) && (
          <>
            {" "}Selecting &quot;Create&quot; against a project below creates a {scopeLabel(service)} named
            after it and opens the console settings page in a new tab — find the name that was just created
            and issue the key from there.
          </>
        )}
      </p>

      {isAdmin && projectsMissingKey.length > 0 && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] p-3 flex flex-col gap-2">
          <span className="text-xs font-medium text-[var(--text-muted)] px-1">
            Projects without an {service} {service === "Anthropic" ? "workspace" : "project"} yet
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {projectsMissingKey.map((p) => (
              <div key={p.id} className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => handleCreate(p.id, p.name)}
                  disabled={isCreating && creatingForProjectId === p.id}
                >
                  {isCreating && creatingForProjectId === p.id ? "Creating…" : <>+ Create for {p.name}</>}
                </Button>
                {justCreatedProjectId === p.id && (
                  <span className="text-xs font-medium text-[var(--accent)]">Created</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {isAdmin && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => setShowAddForm((v) => !v)}>
            {showAddForm ? "Close form" : "+ Register key manually"}
          </Button>
          {!hasAutoCreate(service) && (
            <a
              href={CONSOLE_KEYS_URL[service]}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-sm font-medium text-[var(--accent)] hover:bg-[var(--surface-muted)] transition-colors"
            >
              Open the {service} key page ↗
            </a>
          )}
        </div>
      )}

      {showAddForm && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] p-4 flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
            Project
            <select
              ref={projectRef}
              defaultValue=""
              disabled={isEmergencyKey}
              className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1.5 text-sm w-44 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] disabled:opacity-50"
            >
              <option value="">(Division-wide)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {service !== "Resend" && (
            <label className="flex items-center gap-1.5 text-xs text-[var(--alarm)] pb-1.5">
              <input
                type="checkbox"
                checked={isEmergencyKey}
                onChange={(e) => setIsEmergencyKey(e.target.checked)}
                className="accent-[var(--alarm)]"
              />
              Emergency key — division-wide, available to anyone through emergency issue
            </label>
          )}
          <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
            Label
            <input
              ref={labelRef}
              placeholder={`e.g. ${teamName} ${service} key`}
              className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1.5 text-sm w-56 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
            />
          </label>
          {scopeLabel(service) && (
            <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
              {scopeLabel(service)} ID (optional)
              <input
                ref={externalIdRef}
                placeholder={service === "Anthropic" ? "wrkspc_..." : service === "OpenAI" ? "proj_..." : "communication-504101"}
                className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1.5 text-sm w-44 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
              />
            </label>
          )}
          <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
            Key value{acceptsJsonKey(service) && " (API key or service account JSON)"}
            <textarea
              ref={keyRef}
              rows={acceptsJsonKey(service) ? 3 : 1}
              placeholder={acceptsJsonKey(service) ? 'AIza… or {"type": "service_account", …}' : "sk-…"}
              className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1.5 text-sm w-72 font-mono resize-y focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
            />
            {acceptsJsonKey(service) && (
              <span className="text-[11px] text-[var(--text-faint)] max-w-72">
                Paste either the <span className="font-mono">AIza…</span> key issued from AI Studio, or the
                full service account JSON used for billing lookups.
              </span>
            )}
          </label>
          <Button type="button" variant="primary" size="sm" onClick={handleAdd} disabled={isAdding}>
            Register
          </Button>
        </div>
      )}

      {error && <p className="text-sm text-[var(--alarm)]">{error}</p>}

      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--surface-muted)] text-left text-black/45 dark:text-white/45">
                <th className="px-4 py-3.5 text-[11px] font-medium ">Project</th>
                <th className="px-4 py-3.5 text-[11px] font-medium ">Label</th>
                <th className="px-4 py-3.5 text-[11px] font-medium ">Key</th>
                <th className="px-4 py-3.5 text-[11px] font-medium ">Status</th>
                <th className="px-4 py-3.5 text-[11px] font-medium ">Registered</th>
                {isAdmin && <th className="px-4 py-3.5 text-[11px] font-medium text-right">Manage</th>}
              </tr>
            </thead>
            <tbody>
              {rowsForService.map((r) => (
                <tr key={r.id} className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--surface-muted)] transition-colors">
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    {r.projectName ? (
                      <Badge>{r.projectName}</Badge>
                    ) : (
                      <span className="text-[var(--text-faint)]">Division-wide</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap font-medium">
                    {isAdmin && editingLabelRowId === r.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          value={labelValue}
                          onChange={(e) => setLabelValue(e.target.value)}
                          autoFocus
                          className="rounded-md border border-[var(--border-strong)] bg-transparent px-2 py-1 text-xs w-40 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
                        />
                        <Button type="button" variant="primary" size="sm" onClick={() => handleUpdateLabel(r.id)} disabled={isUpdatingLabel}>
                          Save
                        </Button>
                        <button
                          type="button"
                          onClick={() => setEditingLabelRowId(null)}
                          className="text-xs text-[var(--text-faint)] hover:underline"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        {r.label}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLabelRowId(r.id);
                              setLabelValue(r.label);
                            }}
                            className="text-[11px] font-normal text-[var(--text-faint)] hover:text-[var(--accent)] hover:underline"
                            aria-label="Edit label"
                          >
                            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11.2 2.8a1.7 1.7 0 0 1 2.4 2.4L5.4 13.4l-3.2.8.8-3.2z" /></svg>
                          </button>
                        )}
                      </span>
                    )}
                    {r.isEmergency && (
                      <Badge kind="signal" className="ml-1.5 align-middle">Emergency</Badge>
                    )}
                    {isAdmin && r.status === "active" && !r.externalId && scopeLabel(service) && (
                      <div className="mt-1">
                        {editingExternalIdRowId === r.id ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              value={externalIdValue}
                              onChange={(e) => setExternalIdValue(e.target.value)}
                              placeholder={service === "Anthropic" ? "wrkspc_..." : service === "OpenAI" ? "proj_..." : "communication-504101"}
                              className="rounded-md border border-[var(--border-strong)] bg-transparent px-2 py-1 text-xs w-32 font-mono focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
                            />
                            <Button type="button" variant="primary" size="sm" onClick={() => handleUpdateExternalId(r.id)} disabled={isUpdatingExternalId}>
                              Save
                            </Button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingExternalIdRowId(r.id);
                              setExternalIdValue("");
                            }}
                            className="text-[11px] font-normal text-[var(--text-muted)] hover:underline"
                          >
                            {scopeLabel(service)} ID not set — add it
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap font-mono text-xs text-[var(--text-muted)]">
                    {r.status === "awaiting_key" ? (
                      fillingId === r.id ? (
                        <div className="flex flex-col gap-1.5 items-start">
                          <a
                            href={CONSOLE_KEYS_URL[service]}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--accent)] hover:underline whitespace-nowrap"
                          >
                            {fillAutoOpenBlocked
                              ? "The new tab was blocked — select here to open the console ↗"
                              : "If the console did not open, select here ↗"}
                          </a>
                          <div className="flex items-center gap-1.5">
                            <input
                              value={fillValue}
                              onChange={(e) => setFillValue(e.target.value)}
                              type="password"
                              placeholder="sk-ant-..."
                              className="rounded-md border border-[var(--border-strong)] bg-transparent px-2 py-1 text-xs w-40 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
                            />
                            <Button type="button" variant="primary" size="sm" onClick={() => handleFill(r.id)} disabled={isFilling}>
                              Save
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <span className="text-[var(--text-muted)]">
                          {service === "Anthropic" ? "Workspace" : "Project"} created · key not registered
                        </span>
                      )
                    ) : !isAdmin && r.isEmergency ? (
                      <span className="text-[var(--text-faint)]">Available only through &quot;Emergency issue&quot; above</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span>{r.maskedKey ?? "-"}</span>
                        {r.fullKey && !isAdmin && (
                          <Button type="button" variant="secondary" size="sm" onClick={() => setCopyTarget(r)}>
                            Copy
                          </Button>
                        )}
                        {r.fullKey && isAdmin && (
                          <span className="text-[var(--text-faint)]">Copy from the &quot;API Keys&quot; menu</span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <Badge kind="status" tone={r.status === "active" ? "accent" : "neutral"}>
                      {statusLabel[r.status]}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5 whitespace-nowrap text-[var(--text-muted)]">{r.createdOn}</td>
                  {isAdmin && (
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      {r.status === "awaiting_key" && fillingId !== r.id && (
                        <Button type="button" variant="secondary" size="sm" className="mr-2" onClick={() => handleStartFilling(r.id)}>
                          Register key
                        </Button>
                      )}
                      {r.status !== "revoked" && (
                        <Button type="button" variant="danger" size="sm" onClick={() => setPendingRevokeId(r.id)} disabled={isRevoking}>
                          Revoke
                        </Button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {rowsForService.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} className="px-4 py-6 text-center text-[var(--text-faint)]">
                    No direct {service} keys registered.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
