"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

// Brushing the pointer past a row of markers should not flash a note at each
// one; but once a note has been open, scanning the rest should feel instant.
const COLD_DELAY_MS = 350;
const WARM_FOR_MS = 1200;
let lastOpenedAt = 0;

const TOOLTIP_WIDTH = 256; // w-64
const MARGIN = 8;

export default function HelpTip({ text, label }: { text: ReactNode; label?: string }) {
  const iconRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [warm, setWarm] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const timer = useRef<number | null>(null);
  const noteId = useId();

  function show(immediate: boolean) {
    const isWarm = Date.now() - lastOpenedAt < WARM_FOR_MS;
    setWarm(isWarm || immediate);
    if (immediate || isWarm) {
      lastOpenedAt = Date.now();
      setOpen(true);
      return;
    }
    timer.current = window.setTimeout(() => {
      lastOpenedAt = Date.now();
      setOpen(true);
    }, COLD_DELAY_MS);
  }

  function hide() {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setOpen(false);
  }

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') hide();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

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
      className="relative inline-flex align-middle ml-1.5"
      onMouseEnter={() => show(false)}
      onMouseLeave={hide}
    >
      <button
        type="button"
        aria-label={label ? `About ${label}` : "More information"}
        aria-describedby={open ? noteId : undefined}
        aria-expanded={open}
        onFocus={() => show(true)}
        onBlur={hide}
        onClick={() => (open ? hide() : show(true))}
        className="u-no-press flex items-center justify-center w-[17px] h-[17px] rounded-full border border-[var(--border-strong)] text-[11px] font-medium leading-none text-[var(--text-faint)] cursor-help select-none hover:border-[var(--accent)] hover:text-[var(--accent)]"
      >
        ?
      </button>
      {open && pos && (
        <span
          id={noteId}
          role="tooltip"
          className={`fixed pointer-events-none w-64 max-w-[80vw] rounded-lg bg-[var(--text-strong)] text-[var(--surface)] text-[12px] font-normal tracking-normal px-3 py-2 leading-relaxed shadow-[var(--shadow-lg)] z-30 ${
            warm ? "" : "u-tip-in"
          }`}
          style={{ top: pos.top, left: pos.left }}
        >
          {text}
        </span>
      )}
    </span>
  );
}
