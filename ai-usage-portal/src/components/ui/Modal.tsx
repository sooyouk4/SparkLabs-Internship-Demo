"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";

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
 * a modal has no trigger on screen to grow out of. It leaves the same way but
 * quicker, at 150ms: by then the reader has decided and is waiting on the
 * screen behind it. Without that, a dialog that fades in would vanish in a
 * single frame, which reads as the page having broken rather than closed.
 */
const EXIT_MS = 150;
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

  // `open` going false starts the exit; the dialog unmounts once it is done.
  // Whether it is still leaving is derived rather than stored, so opening again
  // part-way through cancels the exit without a second state update and a quick
  // close-then-open never leaves the panel stuck mid-fade.
  const [exiting, setExiting] = useState(false);
  const leaving = exiting && !open;
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    setExiting(true);
    const t = setTimeout(() => setExiting(false), EXIT_MS);
    return () => clearTimeout(t);
  }, [open]);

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

  if (!open && !leaving) return null;

  return (
    <div
      className={`fixed inset-0 z-[100] flex items-center justify-center p-4 ${
        leaving ? "pointer-events-none" : ""
      }`}
    >
      <div
        className={`absolute inset-0 bg-[rgb(var(--shade)/0.4)] ${
          leaving ? "u-backdrop-out" : "u-backdrop-in"
        }`}
        onClick={dismissible && !leaving ? onClose : undefined}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title ?? "Dialog"}
        aria-labelledby={title ? undefined : labelId}
        tabIndex={-1}
        className={`relative ${widthClassName} max-w-[calc(100vw-2rem)] max-h-[calc(100vh-2rem)] overflow-y-auto overscroll-contain rounded-2xl bg-[var(--surface)] border ${borderClassName} shadow-[var(--shadow-lg)] p-5 sm:p-6 flex flex-col gap-4 ${leaving ? "u-dialog-out" : "u-dialog-in"}`}
      >
        {children}
      </div>
    </div>
  );
}
