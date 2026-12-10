"use client";

import { useCallback, useEffect, useId, useRef, type ReactNode } from "react";

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=hidden])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/**
 * The one dialog in the app.
 *
 * Every overlay goes through here so they all behave the same way: labelled,
 * closed by Escape, focus moved in on open, kept inside while open, and handed
 * back to whatever opened it on close. The entrance is the shared one —
 * scale(.97) plus opacity, centred, 200ms on the single easing token — because
 * a modal has no trigger on screen to grow out of.
 */
export default function Modal({
  open,
  onClose,
  children,
  title,
  widthClassName = "w-[400px]",
  borderClassName = "border-[var(--border)]",
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Names the dialog for screen readers. Falls back to a generic label. */
  title?: string;
  widthClassName?: string;
  borderClassName?: string;
  dismissible?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const returnFocusTo = useRef<HTMLElement | null>(null);
  const labelId = useId();

  const focusable = useCallback(() => {
    const root = panelRef.current;
    if (!root) return [] as HTMLElement[];
    return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null || el === document.activeElement
    );
  }, []);

  // Remember what had focus, move focus into the panel, and give it back on close.
  useEffect(() => {
    if (!open) return;
    returnFocusTo.current = document.activeElement as HTMLElement | null;
    const first = focusable()[0] ?? panelRef.current;
    first?.focus({ preventScroll: true });
    return () => {
      returnFocusTo.current?.focus?.({ preventScroll: true });
    };
  }, [open, focusable]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && dismissible) {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !panelRef.current?.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose, dismissible, focusable]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-[rgb(var(--shade)/0.4)] u-backdrop-in"
        onClick={dismissible ? onClose : undefined}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title ?? "Dialog"}
        aria-labelledby={title ? undefined : labelId}
        tabIndex={-1}
        className={`relative ${widthClassName} max-w-[calc(100vw-2rem)] max-h-[calc(100vh-2rem)] overflow-y-auto overscroll-contain rounded-2xl bg-[var(--surface)] border ${borderClassName} shadow-[var(--shadow-lg)] p-5 sm:p-6 flex flex-col gap-4 u-dialog-in`}
      >
        {children}
      </div>
    </div>
  );
}
