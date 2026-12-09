"use client";

import { useState, useTransition } from "react";
import {
  requestEmergencyKey,
  requestEmergencyDirectKey,
  createProjectAndRequestEmergencyKey,
} from "@/app/projects/actions";
import Button from "@/components/ui/Button";

const NEW_PROJECT_VALUE = "__new__";

type Project = { id: string; name: string };
type Service = "OpenRouter" | "Anthropic" | "OpenAI" | "Gemini";

const SERVICE_LABEL: Record<Service, string> = {
  OpenRouter: "OpenRouter",
  Anthropic: "Anthropic",
  OpenAI: "OpenAI",
  Gemini: "Gemini",
};

export default function EmergencyKeyForm({
  teamId,
  teamName,
  projects,
  directServices,
}: {
  teamId: string;
  teamName: string;
  projects: Project[];
  directServices: ("Anthropic" | "OpenAI" | "Gemini")[];
}) {
  const [open, setOpen] = useState(false);
  const [service, setService] = useState<Service | "">("");
  const [projectId, setProjectId] = useState("");

  const availableServices: Service[] = ["OpenRouter", ...directServices];
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDescription, setNewProjectDescription] = useState("");
  const [newProjectOwnerName, setNewProjectOwnerName] = useState("");
  const [newProjectOwnerEmail, setNewProjectOwnerEmail] = useState("");
  const [newProjectUrl, setNewProjectUrl] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();

  async function handleCopyRevealedKey() {
    if (!revealedKey) return;
    try {
      await navigator.clipboard.writeText(revealedKey);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = revealedKey;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  function handleSubmit() {
    setError(null);
    if (!service) {
      setError("Select which APIs you need.");
      return;
    }
    if (!reason.trim()) {
      setError("Enter a reason for the emergency issue.");
      return;
    }

    if (projectId === NEW_PROJECT_VALUE) {
      if (!newProjectName.trim() || !newProjectDescription.trim()) {
        setError("Enter the new project name and description.");
        return;
      }
      if (!newProjectOwnerName.trim() || !newProjectOwnerEmail.trim()) {
        setError("Enter the owner name and email address.");
        return;
      }
      startTransition(async () => {
        const result = await createProjectAndRequestEmergencyKey(
          teamId,
          teamName,
          service,
          newProjectName,
          newProjectDescription,
          newProjectOwnerName,
          newProjectOwnerEmail,
          newProjectUrl,
          reason
        );
        if (result.ok) {
          setRevealedKey(result.fullKey);
        } else {
          setError(result.error);
        }
      });
      return;
    }

    const project = projects.find((p) => p.id === projectId);
    if (!project) {
      setError("Select a project.");
      return;
    }
    startTransition(async () => {
      const result =
        service === "OpenRouter"
          ? await requestEmergencyKey(project.id, teamId, teamName, project.name, reason)
          : await requestEmergencyDirectKey(teamId, teamName, service, project.id, project.name, reason);
      if (result.ok) {
        setRevealedKey(result.fullKey);
      } else {
        setError(result.error);
      }
    });
  }

  function handleClose() {
    setOpen(false);
    setService("");
    setProjectId("");
    setNewProjectName("");
    setNewProjectDescription("");
    setNewProjectOwnerName("");
    setNewProjectOwnerEmail("");
    setNewProjectUrl("");
    setReason("");
    setError(null);
    setRevealedKey(null);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-start text-xs font-medium text-[var(--alarm)] hover:underline"
      >
        Too urgent to wait for approval (emergency issue)
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-[var(--alarm)]/35 bg-[var(--alarm-soft)] p-5 flex flex-col gap-3">
      <h2 className="text-sm font-medium text-[var(--alarm)]">Emergency issue</h2>
      <p className="text-xs text-[var(--text-muted)]">
        Use this only when you genuinely cannot wait for Business Support to approve. OpenRouter issues a new
        key immediately. For Anthropic, OpenAI and Gemini only administrators can sign in to the console, so
        the division&apos;s pre-registered emergency key is released to you instead. Either way the reason and time
        are recorded, and Business Support reviews it during working hours.
      </p>

      {revealedKey ? (
        <div className="rounded-md border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-3 flex flex-col gap-2">
          <p className="text-xs text-[var(--accent)]">
            {service === "OpenRouter"
              ? "The key has been issued. Use the button below to copy it — you can copy it again at any time from the API key list."
              : "Use the button below to copy the key. This is the division's shared emergency key, so others may be using it too — please stop using it once the urgent work is done."}
          </p>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-[var(--text-faint)]">{"•".repeat(24)}</span>
            <Button type="button" variant="secondary" size="sm" onClick={handleCopyRevealedKey}>
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <Button type="button" variant="ghost" size="sm" className="self-start" onClick={handleClose}>
            Close
          </Button>
        </div>
      ) : (
        <>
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
              <option value={NEW_PROJECT_VALUE}>+ Add a new project</option>
            </select>
            {projects.length === 0 && (
              <span className="text-[var(--text-faint)]">
                This division has no registered projects. Choose &quot;+ Add a new project&quot;.
              </span>
            )}
          </label>
          <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
            Which API do you need?
            <select
              value={service}
              onChange={(e) => setService(e.target.value as Service)}
              className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm"
            >
              <option value="" disabled>
                Select
              </option>
              {availableServices.map((s) => (
                <option key={s} value={s}>
                  {SERVICE_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          {projectId === NEW_PROJECT_VALUE && (
            <div className="flex flex-col gap-3 rounded-lg border border-[var(--border-strong)] p-3">
              <p className="text-xs text-[var(--text-muted)]">
                The new project is registered immediately along with the emergency key. Once Business Support
                grants formal approval, a link to the permanent key is emailed to the owner.
              </p>
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                Project name
                <input
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="e.g. Weekly report automation"
                  className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                What does this project do, roughly?
                <textarea
                  value={newProjectDescription}
                  onChange={(e) => setNewProjectDescription(e.target.value)}
                  rows={2}
                  placeholder="e.g. An agent that gathers weekly metrics and drafts the report"
                  className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm resize-none"
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                  Owner name
                  <input
                    value={newProjectOwnerName}
                    onChange={(e) => setNewProjectOwnerName(e.target.value)}
                    placeholder="e.g. Mina Lee"
                    className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                  Owner email
                  <input
                    value={newProjectOwnerEmail}
                    onChange={(e) => setNewProjectOwnerEmail(e.target.value)}
                    type="email"
                    placeholder="name@example.test"
                    className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
                Related links (optional)
                <input
                  value={newProjectUrl}
                  onChange={(e) => setNewProjectUrl(e.target.value)}
                  type="url"
                  placeholder="Notion, GitHub, etc."
                  className="rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm"
                />
              </label>
            </div>
          )}
          <label className="flex flex-col gap-1 text-xs text-[var(--text-muted)]">
            Reason for the emergency
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              placeholder="e.g. Urgent customer enquiries that must be handled over the weekend"
              className="rounded-lg border border-[var(--alarm)]/35 bg-transparent focus:outline-none focus:border-[var(--alarm)] focus:ring-1 focus:ring-[var(--alarm)] transition-colors px-3 py-2 text-sm resize-none"
            />
          </label>
          {error && <p className="text-xs text-[var(--alarm)]">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="danger" size="sm" onClick={handleSubmit} disabled={isPending}>
              {isPending ? "Issuing…" : "Request emergency issue"}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={handleClose}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
