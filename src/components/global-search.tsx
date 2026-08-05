"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SearchEntry } from "@/app/api/search/route";

const MAX_RESULTS = 24;

export default function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [entries, setEntries] = useState<SearchEntry[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/search", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const json = await res.json();
      setEntries(json.entries ?? []);
      setLoadError(false);
    } catch {
      setEntries([]);
      setLoadError(true);
    }
  }, []);

  const openPalette = useCallback(() => {
    setQuery("");
    setActiveIndex(0);
    setOpen(true);
    if (entries === null) load();
  }, [entries, load]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((wasOpen) => {
          if (wasOpen) return false;
          openPalette();
          return true;
        });
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openPalette]);

  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const results = useMemo(() => {
    if (!entries) return [];
    const q = query.trim().toLowerCase();
    if (!q) return entries.filter((e) => e.group === "Menu").slice(0, MAX_RESULTS);

    const scored = entries
      .map((entry) => {
        const label = entry.label.toLowerCase();
        const hint = (entry.hint ?? "").toLowerCase();
        if (label.startsWith(q)) return { entry, score: 0 };
        if (label.includes(q)) return { entry, score: 1 };
        if (hint.includes(q)) return { entry, score: 2 };
        return null;
      })
      .filter((v): v is { entry: SearchEntry; score: number } => v !== null)
      .sort((a, b) => a.score - b.score);

    return scored.slice(0, MAX_RESULTS).map((s) => s.entry);
  }, [entries, query]);

  const go = useCallback(
    (entry: SearchEntry | undefined) => {
      if (!entry) return;
      setOpen(false);
      router.push(entry.href);
    },
    [router]
  );

  function onInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;

    if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(results[activeIndex]);
    }
  }

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  return (
    <>
      <button
        type="button"
        onClick={openPalette}
        className="flex items-center gap-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-[13px] text-[var(--text-faint)] hover:border-[var(--border-strong)] hover:text-[var(--text-muted)] transition-colors"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <span className="flex-1 text-left">Search</span>
        <kbd className="rounded border border-[var(--border-strong)] px-1.5 py-0.5 text-[10px] font-medium tabular-nums">
          ⌘K
        </kbd>
      </button>

      {open && (
        <div className="fixed inset-0 z-[110] flex items-start justify-center px-4 pt-[12vh]">
          <div
            className="absolute inset-0 bg-black/40"
            style={{ animation: "modal-backdrop-in 0.15s ease-out" }}
            onClick={() => setOpen(false)}
          />
          <div
            className="relative w-full max-w-[560px] rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-lg)] overflow-hidden"
            style={{ animation: "modal-panel-in 0.15s ease-out" }}
          >
            <div className="flex items-center gap-2.5 px-4 border-b border-[var(--border)]">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                className="text-[var(--text-faint)] shrink-0"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={onInputKeyDown}
                placeholder="Search divisions, projects, keys and menus"
                className="flex-1 bg-transparent py-3.5 text-sm outline-none placeholder:text-[var(--text-faint)]"
              />
              <kbd className="rounded border border-[var(--border-strong)] px-1.5 py-0.5 text-[10px] text-[var(--text-faint)]">
                ESC
              </kbd>
            </div>

            <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-2">
              {entries === null && <p className="px-3 py-6 text-center text-sm text-[var(--text-faint)]">Loading…</p>}
              {loadError && (
                <p className="px-3 py-6 text-center text-sm text-[var(--text-faint)]">
                  The search index could not be loaded. Try opening it again shortly.
                </p>
              )}
              {entries !== null && !loadError && results.length === 0 && (
                <p className="px-3 py-6 text-center text-sm text-[var(--text-faint)]">
                  Nothing matches &quot;{query}&quot;.
                </p>
              )}
              {results.map((entry, i) => {
                const prev = results[i - 1];
                const showGroup = !prev || prev.group !== entry.group;
                return (
                  <div key={`${entry.group}-${entry.href}-${entry.label}-${i}`}>
                    {showGroup && (
                      <div className="px-3 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--text-faint)]">
                        {entry.group}
                      </div>
                    )}
                    <button
                      type="button"
                      data-active={i === activeIndex}
                      onMouseEnter={() => setActiveIndex(i)}
                      onClick={() => go(entry)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                        i === activeIndex
                          ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "text-[var(--text-strong)] hover:bg-[var(--surface-muted)]"
                      }`}
                    >
                      <span className="truncate font-medium">{entry.label}</span>
                      {entry.hint && (
                        <span className="shrink-0 text-[11px] text-[var(--text-faint)]">{entry.hint}</span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
