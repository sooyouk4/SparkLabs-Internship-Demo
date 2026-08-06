"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const TOOLTIP_WIDTH = 256; // w-64
const MARGIN = 8;

export default function HelpTip({ text }: { text: ReactNode }) {
  const iconRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || !iconRef.current) return;
    const rect = iconRef.current.getBoundingClientRect();

    const estimatedHeight = 70;
    const spaceRight = window.innerWidth - rect.right;
    const openLeft = spaceRight < TOOLTIP_WIDTH + MARGIN * 2;
    const left = openLeft ? rect.left - TOOLTIP_WIDTH - MARGIN : rect.right + MARGIN;

    const centerTop = rect.top + rect.height / 2 - estimatedHeight / 2;
    const top = Math.min(Math.max(centerTop, MARGIN), window.innerHeight - estimatedHeight - MARGIN);

    setPos({ top, left });
  }, [open]);

  return (
    <span
      ref={iconRef}
      className="relative inline-flex align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <span
        tabIndex={0}
        className="flex items-center justify-center w-[15px] h-[15px] rounded-full border border-[var(--border-strong)] text-[9px] font-semibold leading-none text-[var(--text-faint)] cursor-help select-none transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
      >
        ?
      </span>
      {open && pos && (
        <span
          className="fixed pointer-events-none w-64 max-w-[80vw] rounded-lg bg-[var(--text-strong)] text-[var(--surface)] text-xs font-normal normal-case tracking-normal px-3 py-2 leading-relaxed shadow-[var(--shadow-lg)] z-30"
          style={{ top: pos.top, left: pos.left }}
        >
          {text}
        </span>
      )}
    </span>
  );
}
