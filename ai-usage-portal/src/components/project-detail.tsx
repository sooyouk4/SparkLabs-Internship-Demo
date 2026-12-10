"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  updateProjectOwner,
  updateProjectLinks,
  updateProjectName,
  requestAdditionalService,
  requestAdditionalOpenRouterKey,
} from "@/app/projects/actions";
import { logSubscriptionUsage } from "@/app/subscriptions/actions";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import ProjectLinksEditor, { LINK_TYPE_LABEL, type ProjectLink } from "@/components/project-links-editor";
import { sortProjectLinks } from "@/lib/project-links";
import { formatDateTime } from "@/lib/format-datetime";

export type ProjectUsageEntry = {
  source: "API Keys" | "Subscriptions";
  itemLabel: string;
  copiedBy: string;
  purpose: string | null;
  copiedAt: string;
};

export type ModelEstimate = { model: string; provider: string; usageUsd: number; requests: number };

export type ProjectDetailData = {
  id: string;
  teamName: string;
  name: string;
  links: ProjectLink[];
  ownerName: string | null;
  ownerEmail: string | null;
  description: string | null;
  impactNote: string | null;
  estimatedSavingsKrw: number | null;
  usageLog: ProjectUsageEntry[];
  modelEstimate: ModelEstimate[];
  allocationBasis: "measured" | "copy_count" | "even_split" | "full";
  teamSubscriptions: { id: string; name: string }[];
  hasActiveOpenrouter: boolean;
  hasActiveAnthropic: boolean;
  hasActiveOpenai: boolean;
  hasActiveResend: boolean;
  hasActiveGemini: boolean;
};

function formatUsd(n: number) {
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const basisLabel: Record<ProjectDetailData["allocationBasis"], string> = {
  measured: "Actual usage on this project's own key (measured)",
  copy_count: "Estimated, apportioned by how often this project copied the key",
  even_split: "Estimated — too few copy records, so split evenly across the division's projects",
  full: "This is the division's only project, so the full division usage is shown",
};

export default function ProjectDetail({ project }: { project: ProjectDetailData }) {
  const router = useRouter();

  const [editingOwner, setEditingOwner] = useState(false);
  const [ownerName, setOwnerName] = useState(project.ownerName ?? "");
  const [ownerEmail, setOwnerEmail] = useState(project.ownerEmail ?? "");
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [isSavingOwner, startSavingOwner] = useTransition();

  const [editingUrl, setEditingUrl] = useState(false);
  const [links, setLinks] = useState<ProjectLink[]>(project.links);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [isSavingUrl, startSavingUrl] = useTransition();

  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(project.name);
  const [nameChangeReason, setNameChangeReason] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [isSavingName, startSavingName] = useTransition();

  const missingServices: { key: "Anthropic" | "OpenAI" | "Resend" | "Gemini"; label: string }[] = [
    !project.hasActiveAnthropic && { key: "Anthropic" as const, label: "Anthropic direct API key" },
    !project.hasActiveOpenai && { key: "OpenAI" as const, label: "OpenAI direct API key" },
    !project.hasActiveGemini && { key: "Gemini" as const, label: "Gemini key" },
    !project.hasActiveResend && { key: "Resend" as const, label: "Resend key" },
  ].filter((v): v is { key: "Anthropic" | "OpenAI" | "Resend" | "Gemini"; label: string } => Boolean(v));

  const [requestingService, setRequestingService] = useState<string | null>(null);
  const [requestedServices, setRequestedServices] = useState<Set<string>>(new Set());
  const [requestError, setRequestError] = useState<string | null>(null);
  const [isRequestingService, startRequestingService] = useTransition();

  function handleRequestService(service: "Anthropic" | "OpenAI" | "Resend" | "Gemini") {
    setRequestError(null);
    setRequestingService(service);
    startRequestingService(async () => {
      const res = await requestAdditionalService(project.id, service);
      setRequestingService(null);
      if (res.ok) {
        setRequestedServices((prev) => new Set(prev).add(service));
      } else {
        setRequestError(res.error);
      }
    });
  }

  const [isRequestingOpenRouter, startRequestingOpenRouter] = useTransition();
  const [openRouterRequested, setOpenRouterRequested] = useState(false);
  const [openRouterLimit, setOpenRouterLimit] = useState("");

  function handleRequestOpenRouter() {
    setRequestError(null);
    startRequestingOpenRouter(async () => {
      const res = await requestAdditionalOpenRouterKey(project.id, openRouterLimit ? Number(openRouterLimit) : null);
      if (res.ok) {
        setOpenRouterRequested(true);
      } else {
        setRequestError(res.error);
      }
    });
  }

  const [loggingSub, setLoggingSub] = useState(false);
  const [subId, setSubId] = useState("");
  const [subPurpose, setSubPurpose] = useState("");
  const [subError, setSubError] = useState<string | null>(null);
  const [subDone, setSubDone] = useState(false);
  const [isSavingSub, startSavingSub] = useTransition();

  function handleLogSubscription() {
    setSubError(null);
    if (!subId) {
      setSubError("Select a subscription.");
      return;
    }
    if (!subPurpose.trim()) {
      setSubError("Enter a purpose.");
      return;
    }
    startSavingSub(async () => {
      const res = await logSubscriptionUsage(subId, project.id, subPurpose);
      if (res.ok) {
        setSubDone(true);
        setSubId("");
        setSubPurpose("");
        router.refresh();
      } else {
        setSubError(res.error);
      }
    });
  }

  function handleSaveOwner() {
    setOwnerError(null);
    startSavingOwner(async () => {
      const res = await updateProjectOwner(project.id, ownerName, ownerEmail);
      if (res.ok) {
        setEditingOwner(false);
      } else {
        setOwnerError(res.error);
      }
    });
  }

  function handleSaveUrl() {
    setUrlError(null);
    startSavingUrl(async () => {
      const res = await updateProjectLinks(project.id, links.filter((l) => l.url.trim()));
      if (res.ok) {
        setEditingUrl(false);
      } else {
        setUrlError(res.error);
      }
    });
  }

  function handleSaveName() {
    setNameError(null);
    startSavingName(async () => {
      const res = await updateProjectName(project.id, name, nameChangeReason);
      if (res.ok) {
        setEditingName(false);
        setNameChangeReason("");
      } else {
        setNameError(res.error);
      }
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] p-5">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge>{project.teamName}</Badge>
          <h1 className="text-lg">{project.name}</h1>
          {!editingName && (
            <button type="button" onClick={() => setEditingName(true)} className="text-xs text-[var(--accent)] hover:underline">
              Rename
            </button>
          )}
          {!editingUrl &&
            sortProjectLinks(project.links).map((link, i) => (
              <a
                key={i}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                {link.type === "custom" && link.label ? link.label : LINK_TYPE_LABEL[link.type]} ↗
              </a>
            ))}
          {!editingUrl && (
            <button type="button" onClick={() => setEditingUrl(true)} className="text-xs text-[var(--accent)] hover:underline">
              Edit links
            </button>
          )}
        </div>

        {editingName && (
          <div className="flex flex-col gap-2 mt-2 rounded-lg border border-[var(--border-strong)] p-3">
            <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
              Project name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1 text-sm focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
              Reason for the change (kept in the audit log)
              <textarea
                value={nameChangeReason}
                onChange={(e) => setNameChangeReason(e.target.value)}
                rows={2}
                placeholder="e.g. The project scope changed, so the name is being made clearer"
                className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1 text-sm resize-none focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
              />
            </label>
            {nameError && <p className="text-xs text-[var(--alarm)]">{nameError}</p>}
            <div className="flex gap-2">
              <Button type="button" variant="primary" size="sm" onClick={handleSaveName} disabled={isSavingName}>
                Save
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEditingName(false);
                  setName(project.name);
                  setNameChangeReason("");
                  setNameError(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {editingUrl && (
          <div className="flex flex-col gap-2 mt-2 rounded-lg border border-[var(--border-strong)] p-3">
            <ProjectLinksEditor links={links} onChange={setLinks} />
            <div className="flex items-center gap-2">
              <Button type="button" variant="primary" size="sm" onClick={handleSaveUrl} disabled={isSavingUrl}>
                Save
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEditingUrl(false);
                  setLinks(project.links);
                  setUrlError(null);
                }}
              >
                Cancel
              </Button>
            </div>
            {urlError && <p className="text-xs text-[var(--alarm)]">{urlError}</p>}
          </div>
        )}
        {editingOwner ? (
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <input
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="Owner name"
              className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1 text-xs w-32 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
            />
            <input
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              placeholder="Owner email"
              className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1 text-xs w-52 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
            />
            <Button type="button" variant="primary" size="sm" onClick={handleSaveOwner} disabled={isSavingOwner}>
              Save
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditingOwner(false);
                setOwnerName(project.ownerName ?? "");
                setOwnerEmail(project.ownerEmail ?? "");
                setOwnerError(null);
              }}
            >
              Cancel
            </Button>
            {ownerError && <p className="text-xs text-[var(--alarm)] w-full">{ownerError}</p>}
          </div>
        ) : (
          <p className="text-xs text-[var(--text-faint)] mt-2 flex items-center gap-2">
            {project.ownerName || project.ownerEmail ? (
              <>
                Owner: {project.ownerName ?? ""}
                {project.ownerEmail ? <> · {project.ownerEmail}</> : null}
              </>
            ) : (
              "No owner set"
            )}
            <button type="button" onClick={() => setEditingOwner(true)} className="text-[var(--accent)] hover:underline">
              Edit
            </button>
          </p>
        )}
        {project.description && (
          <p className="text-sm text-[var(--text-muted)] mt-2">{project.description}</p>
        )}
      </div>

      {(missingServices.length > 0 || !project.hasActiveOpenrouter) && (
        <div className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] p-5">
          <h2 className="text-sm font-medium mb-1">Request an additional key</h2>
          <p className="text-xs text-[var(--text-muted)] mb-3">
            Request a service you did not ask for at registration, or one whose key was revoked and is needed
            again. Business Support is notified, and an administrator issues and registers the key.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {!project.hasActiveOpenrouter && (
              <>
                <label className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  Monthly limit (USD, optional)
                  <input
                    type="number"
                    min={0}
                    value={openRouterLimit}
                    onChange={(e) => setOpenRouterLimit(e.target.value)}
                    placeholder="No limit"
                    disabled={isRequestingOpenRouter || openRouterRequested}
                    className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1 text-sm w-24 focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] disabled:opacity-50"
                  />
                </label>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isRequestingOpenRouter || openRouterRequested}
                  onClick={handleRequestOpenRouter}
                >
                  {openRouterRequested ? (
                    <span className="inline-flex items-center gap-1.5"><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>OpenRouter key requested</span>
                  ) : isRequestingOpenRouter ? (
                    "Requesting…"
                  ) : (
                    "Request an OpenRouter key"
                  )}
                </Button>
              </>
            )}
            {missingServices.map((s) => {
              const requested = requestedServices.has(s.key);
              return (
                <Button
                  key={s.key}
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={requested || (isRequestingService && requestingService === s.key)}
                  onClick={() => handleRequestService(s.key)}
                >
                  {requested ? (
                    <span className="inline-flex items-center gap-1.5"><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>{s.label} requested</span>
                  ) : isRequestingService && requestingService === s.key ? (
                    "Requesting…"
                  ) : (
                    <>+ Request {s.label}</>
                  )}
                </Button>
              );
            })}
          </div>
          {openRouterRequested && (
            <p className="text-xs text-[var(--accent)] mt-2">
              Requested — once Business Support issues it, you can copy it from the &quot;API Keys&quot; menu.
            </p>
          )}
          {requestError && <p className="text-xs text-[var(--alarm)] mt-2">{requestError}</p>}
        </div>
      )}

      <div className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] p-5">
        <h2 className="text-sm font-medium">
          Estimated usage by model (last 30 days)
          <span className="block text-xs font-normal text-[var(--text-faint)] mt-0.5">
            {basisLabel[project.allocationBasis]}
          </span>
        </h2>
        <div className="mt-3 flex flex-col gap-1.5">
          {project.modelEstimate.map((m) => (
            <div key={m.model} className="flex items-center justify-between text-sm">
              <span className="text-[var(--text-muted)]">
                {m.model} <span className="text-[var(--text-faint)]">({m.provider})</span>
              </span>
              <span className="tabular-nums text-[var(--text-muted)]">
                {m.requests} requests · {formatUsd(m.usageUsd)}
              </span>
            </div>
          ))}
          {project.modelEstimate.length === 0 && (
            <p className="text-sm text-[var(--text-faint)]">No usage data yet.</p>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--panel-edge)] bg-[var(--surface)] shadow-[var(--shadow-panel)] p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-medium">API key and subscription usage log</h2>
          {project.teamSubscriptions.length > 0 && !loggingSub && (
            <button
              type="button"
              onClick={() => {
                setLoggingSub(true);
                setSubDone(false);
              }}
              className="text-xs text-[var(--accent)] hover:underline"
            >
              Record subscription use
            </button>
          )}
        </div>

        {loggingSub && (
          <div className="flex flex-col gap-2 mb-4 rounded-lg border border-[var(--border-strong)] p-3">
            {subDone ? (
              <>
                <p className="text-xs text-[var(--accent)]">Recorded.</p>
                <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setLoggingSub(false)}>
                  Close
                </Button>
              </>
            ) : (
              <>
                <p className="text-xs text-[var(--text-muted)]">
                  Flat-rate subscriptions such as Claude Pro/Max are not metered automatically. Record which
                  subscription you used for this project.
                </p>
                <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                  Subscription
                  <select
                    value={subId}
                    onChange={(e) => setSubId(e.target.value)}
                    className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1 text-sm focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
                  >
                    <option value="" disabled>
                      Select a subscription
                    </option>
                    {project.teamSubscriptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                  Purpose
                  <textarea
                    value={subPurpose}
                    onChange={(e) => setSubPurpose(e.target.value)}
                    rows={2}
                    placeholder="e.g. Drafting this week's report"
                    className="rounded-lg border border-[var(--border-strong)] bg-transparent px-2 py-1 text-sm resize-none focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)]"
                  />
                </label>
                {subError && <p className="text-xs text-[var(--alarm)]">{subError}</p>}
                <div className="flex gap-2">
                  <Button type="button" variant="primary" size="sm" onClick={handleLogSubscription} disabled={isSavingSub}>
                    {isSavingSub ? "Saving…" : "Log"}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setLoggingSub(false)}>
                    Cancel
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        <div className="flex flex-col gap-2">
          {project.usageLog.map((u, i) => (
            <div key={i} className="text-xs text-[var(--text-muted)]">
              <Badge className="mr-1 text-2xs">{u.source}</Badge>
              <span className="font-medium">{u.itemLabel}</span> · {u.copiedBy} ·{" "}
              {formatDateTime(u.copiedAt)}
              {u.purpose && <span className="block text-[var(--text-muted)] mt-0.5">— {u.purpose}</span>}
            </div>
          ))}
          {project.usageLog.length === 0 && (
            <p className="text-sm text-[var(--text-faint)]">No usage recorded yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
