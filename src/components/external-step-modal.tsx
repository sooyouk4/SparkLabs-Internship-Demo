"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";

// Opens the provider console in a new tab as soon as the step appears, and
// reports back when the browser refuses so the fallback link can be offered.
//
// The window itself is an external system, so the attempt belongs in an effect.
// The result is reported from a microtask callback rather than from the effect
// body: it still resolves before the browser paints, so the fallback message is
// never shown in the wrong state, but the state update is not a synchronous
// cascade out of the effect.
export function useAutoOpenExternal(open: boolean, url: string | null): boolean {
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !url) return;
    let cancelled = false;

    queueMicrotask(() => {
      if (cancelled) return;
      let didBlock = false;
      try {
        if (!window.open(url, "_blank", "noopener,noreferrer")) didBlock = true;
      } catch {
        didBlock = true;
      }
      setBlockedUrl(didBlock ? url : null);
    });

    return () => {
      cancelled = true;
    };
  }, [open, url]);

  // Tying the flag to the URL it applies to means a different step never
  // inherits a previous step's blocked state.
  return blockedUrl !== null && blockedUrl === url;
}

export function ExternalOpenFallback({
  url,
  label,
  blocked,
}: {
  url: string;
  label: string;
  blocked: boolean;
}) {
  return (
    <div className="rounded-lg border border-[var(--border-strong)] p-3 flex flex-col gap-2">
      <p className="text-xs text-[var(--text-muted)]">
        {blocked
          ? "Your browser blocked the new tab. Use the button below to open it yourself."
          : "Did the new tab not open? Use the button below to open it yourself."}
      </p>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center justify-center rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-medium text-white hover:opacity-90 transition-opacity"
      >
        {label} ↗
      </a>
    </div>
  );
}

function MultiExternalStepLink({ open, url, label }: { open: boolean; url: string; label: string }) {
  const blocked = useAutoOpenExternal(open, url);
  return <ExternalOpenFallback url={url} label={label} blocked={blocked} />;
}

export function MultiExternalStepModal({
  open,
  steps,
  title,
  description,
  onDone,
}: {
  open: boolean;
  steps: { url: string; label: string }[];
  title: string;
  description: string;
  onDone: () => void;
}) {
  return (
    <Modal open={open} onClose={onDone} dismissible={false} borderClassName="border-[var(--accent)]/40">
      <h3 className="text-base font-semibold tracking-[-0.01em]">{title}</h3>
      <p className="text-sm text-[var(--text-strong)] leading-relaxed">{description}</p>
      <div className="flex flex-col gap-2">
        {steps.map((s) => (
          <MultiExternalStepLink key={s.url} open={open} url={s.url} label={s.label} />
        ))}
      </div>
      <div className="flex justify-end">
        <Button type="button" variant="primary" onClick={onDone}>
          Done
        </Button>
      </div>
    </Modal>
  );
}

export default function ExternalStepModal({
  open,
  url,
  title,
  description,
  linkLabel,
  onDone,
}: {
  open: boolean;
  url: string;
  title: string;
  description: string;
  linkLabel: string;
  onDone: () => void;
}) {
  const autoOpenBlocked = useAutoOpenExternal(open, url);

  return (
    <Modal open={open} onClose={onDone} dismissible={false} borderClassName="border-[var(--accent)]/40">
      <h3 className="text-base font-semibold tracking-[-0.01em]">{title}</h3>

      <p className="text-sm text-[var(--text-strong)] leading-relaxed">{description}</p>

      <ExternalOpenFallback url={url} label={linkLabel} blocked={autoOpenBlocked} />

      <div className="flex justify-end">
        <Button type="button" variant="primary" onClick={onDone}>
          Done
        </Button>
      </div>
    </Modal>
  );
}
