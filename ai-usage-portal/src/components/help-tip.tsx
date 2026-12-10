"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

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
  const noteRef = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; origin: string } | null>(null);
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

    // The note's height depends on how long the text is, so it is measured
    // once it exists rather than assumed. On the first pass the note has not
    // rendered yet; the effect runs again with `pos` set and corrects it.
    const height = noteRef.current?.offsetHeight ?? 0;
    const width = noteRef.current?.offsetWidth ?? TOOLTIP_WIDTH;

    const spaceRight = window.innerWidth - rect.right;
    const openLeft = spaceRight < width + MARGIN * 2;
    const rawLeft = openLeft ? rect.left - width - MARGIN : rect.right + MARGIN;
    const left = Math.min(
      Math.max(rawLeft, MARGIN),
      Math.max(MARGIN, window.innerWidth - width - MARGIN)
    );

    const centerTop = rect.top + rect.height / 2 - height / 2;
    const top = Math.min(
      Math.max(centerTop, MARGIN),
      Math.max(MARGIN, window.innerHeight - height - MARGIN)
    );

    // The note already knows which side of the marker it opened on, so it grows
    // out of that side instead of out of its own middle. Vertically it is
    // usually centred on the marker, but near an edge it is pushed away from
    // it, and the origin follows wherever it ended up.
    const originY = Math.min(Math.max(rect.top + rect.height / 2 - top, 0), Math.max(height, 1));
    const origin = `${openLeft ? "right" : "left"} ${Math.round(originY)}px`;
    if (
      pos &&
      Math.abs(pos.top - top) < 1 &&
      Math.abs(pos.left - left) < 1 &&
      pos.origin === origin
    )
      return;
    setPos({ top, left, origin });
  }, [open, pos]);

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
        className="u-no-press flex items-center justify-center w-[17px] h-[17px] rounded-full border border-[var(--border-strong)] text-2xs font-medium leading-none text-[var(--text-faint)] cursor-help select-none hover:border-[var(--accent)] hover:text-[var(--accent)]"
      >
        ?
      </button>
      {open && (
        <span
          id={noteId}
          role="tooltip"
          ref={noteRef}
          className={`fixed pointer-events-none w-64 max-w-[80vw] whitespace-normal break-words text-left normal-case rounded-lg bg-[var(--text-strong)] text-[var(--surface)] text-xs font-normal tracking-normal px-3 py-2 leading-relaxed shadow-[var(--shadow-lg)] z-30 ${
            warm ? "" : "u-tip-in"
          }`}
          style={
            {
              top: pos?.top ?? 0,
              left: pos?.left ?? 0,
              visibility: pos ? "visible" : "hidden",
              "--tip-origin": pos?.origin ?? "center",
            } as CSSProperties
          }
        >
          {text}
        </span>
      )}
    </span>
  );
}
