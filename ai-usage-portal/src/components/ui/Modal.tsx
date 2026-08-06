"use client";

import { useEffect, type ReactNode } from "react";

export default function Modal({
  open,
  onClose,
  children,
  widthClassName = "w-[400px]",
  borderClassName = "border-[var(--border)]",
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  widthClassName?: string;
  borderClassName?: string;
  dismissible?: boolean;
}) {
  useEffect(() => {
    if (!open || !dismissible) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, dismissible]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center">
      <div
        className="absolute inset-0 bg-black/40"
        style={{ animation: "modal-backdrop-in 0.15s ease-out" }}
        onClick={dismissible ? onClose : undefined}
      />
      <div
        className={`relative ${widthClassName} max-w-[90vw] rounded-2xl bg-white dark:bg-neutral-900 border ${borderClassName} shadow-2xl p-5 sm:p-6 flex flex-col gap-4`}
        style={{ animation: "modal-panel-in 0.15s ease-out" }}
      >
        {children}
      </div>
    </div>
  );
}
