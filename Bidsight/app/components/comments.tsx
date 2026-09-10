"use client";

import { useEffect, useState } from "react";
import type { CommentRow } from "@/lib/types";

/**
 * Team comments.
 *
 * Somewhere to record "here is why I think this is right / wrong" after reading
 * the screening rationale. The decision is one value for the team; this is
 * where the individual views accumulate, and it is what you need later to
 * reconstruct how something was settled.
 *
 * The author comes from the current identity, not from the form.
 */
const STANCES = [
  { value: "good", label: "For", tone: "var(--color-s5)", tint: "var(--color-s5-tint)", text: "var(--color-s5-text)" },
  { value: "bad", label: "Against", tone: "var(--color-s1)", tint: "var(--color-s1-tint)", text: "var(--color-s1-text)" },
  { value: "neutral", label: "Note", tone: "var(--color-ink-300)", tint: "var(--color-ink-100)", text: "var(--color-ink-600)" },
] as const;

function stanceOf(v: string) {
  return STANCES.find((s) => s.value === v) ?? STANCES[2];
}

function when(iso: string) {
  const d = new Date(iso);
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export default function Comments({ noticeId }: { noticeId: string }) {
  const [rows, setRows] = useState<CommentRow[] | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [stance, setStance] = useState<string>("good");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetch(`/api/comments?noticeIds=${encodeURIComponent(noticeId)}`)
      .then((r) => r.json())
      .then((d: { comments?: CommentRow[]; me?: string | null }) => {
        if (!alive) return;
        setRows(d.comments ?? []);
        setMe(d.me ?? null);
      })
      .catch(() => alive && setRows([]));
    return () => {
      alive = false;
    };
  }, [noticeId]);

  async function submit() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ noticeId, stance, body }),
      });
      const d = (await res.json()) as { comment?: CommentRow; error?: string };
      if (!res.ok) {
        setError(d.error ?? "Could not save");
        return;
      }
      if (d.comment) setRows((r) => [...(r ?? []), d.comment!]);
      setText("");
    } catch {
      setError("Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    const res = await fetch(`/api/comments?id=${id}`, { method: "DELETE" });
    if (res.ok) setRows((r) => (r ?? []).filter((c) => c.id !== id));
  }

  const good = (rows ?? []).filter((c) => c.stance === "good").length;
  const bad = (rows ?? []).filter((c) => c.stance === "bad").length;

  return (
    <div>
      <h4 className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-ink-400">
        Team view
        {rows && rows.length > 0 && (
          <span className="flex items-center gap-1.5 normal-case tracking-normal">
            <Tally n={good} s={stanceOf("good")} />
            <Tally n={bad} s={stanceOf("bad")} />
          </span>
        )}
      </h4>

      <div className="rounded-[10px] border border-ink-200 bg-white">
        {rows === null ? (
          <div className="px-3 py-3 text-[12px] text-ink-400">Loading…</div>
        ) : rows.length === 0 ? (
          <div className="px-3 py-3 text-[12px] text-ink-400">
            Nothing yet. Read the rationale above and record what you think.
          </div>
        ) : (
          <ul className="divide-y divide-ink-100">
            {rows.map((c) => {
              const s = stanceOf(c.stance);
              return (
                <li key={c.id} className="flex gap-2.5 px-3 py-2.5">
                  <span
                    aria-hidden
                    className="mt-[6px] h-2 w-2 shrink-0 rounded-full"
                    style={{ background: s.tone }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[12px] font-bold text-ink-700">
                        {c.author_name || c.author}
                      </span>
                      <span
                        className="rounded px-1.5 py-[1px] text-[11px] font-bold"
                        style={{ background: s.tint, color: s.text }}
                      >
                        {s.label}
                      </span>
                      <span className="text-[11.5px] text-ink-300">{when(c.created_at)}</span>
                      {me && c.author === me && (
                        <button
                          onClick={() => remove(c.id)}
                          title="Delete your comment. This cannot be undone"
                          className="ml-auto text-[11.5px] text-ink-300 hover:text-ink-600"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                    <p className="prose-body mt-0.5 whitespace-pre-wrap text-[12.5px] text-ink-700">
                      {c.body}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="border-t border-ink-100 p-2.5">
          <div className="mb-1.5 flex gap-1">
            {STANCES.map((s) => (
              <button
                key={s.value}
                onClick={() => setStance(s.value)}
                title={`Tag this comment as "${s.label}" — the team scans by colour later`}
                className="rounded-md px-2.5 py-1 text-[12px] font-bold transition"
                style={
                  stance === s.value
                    ? { background: s.tint, color: s.text, boxShadow: `inset 0 0 0 1px ${s.tone}` }
                    : { background: "transparent", color: "var(--color-ink-400)" }
                }
              >
                {s.label}
              </button>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // These run to several lines, so Enter stays as a newline and
              // Ctrl/Cmd+Enter posts.
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") submit();
            }}
            rows={2}
            placeholder={
              stance === "good"
                ? "What makes this a fit?"
                : stance === "bad"
                  ? "What is the problem with it?"
                  : "Anything worth recording"
            }
            className="w-full resize-y rounded-lg border border-ink-200 px-2.5 py-2 text-[13px] leading-relaxed transition placeholder:text-ink-300 hover:border-ink-300 focus:border-brand-500"
          />
          <div className="mt-1.5 flex items-center gap-2">
            <button
              onClick={submit}
              disabled={busy || !text.trim()}
              title="Post a comment the team can see (Ctrl/Cmd+Enter also works)"
              className="rounded-lg bg-ink-900 px-3 py-1.5 text-[12px] font-semibold text-white transition hover:bg-ink-700 disabled:opacity-35"
            >
              {busy ? "Saving…" : "Post"}
            </button>
            <span className="text-[11.5px] text-ink-300">Ctrl/Cmd+Enter</span>
            {error && <span className="text-[12px] text-[var(--color-s1-text)]">{error}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

function Tally({ n, s }: { n: number; s: (typeof STANCES)[number] }) {
  if (n === 0) return null;
  return (
    <span
      className="tnum rounded px-1.5 py-[1px] text-[11px] font-bold"
      style={{ background: s.tint, color: s.text }}
    >
      {s.label} {n}
    </span>
  );
}
