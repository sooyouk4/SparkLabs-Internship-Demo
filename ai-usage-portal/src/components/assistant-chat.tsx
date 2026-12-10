"use client";

import { useState, useRef, useEffect } from "react";

type Message = { role: "user" | "assistant"; content: string };

export default function AssistantChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open]);

  async function handleSend() {
    const text = input.trim();
    if (!text || loading) return;
    const next = [...messages, { role: "user" as const, content: text }];
    setMessages(next);
    setInput("");
    setLoading(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Something went wrong.");
      setMessages([...next, { role: "assistant", content: json.reply }]);
    } catch (e) {
      setMessages([
        ...next,
        { role: "assistant", content: String(e instanceof Error ? e.message : e) },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50">
      {open && (
        <div className="mb-3 w-[calc(100vw-2rem)] sm:w-[360px] h-[70vh] max-h-[480px] rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
            <div>
              <div className="text-sm font-medium">Quick answers</div>
              <div className="text-xs text-[var(--text-faint)]">
                Model suggestions · free credits · how to use the portal
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-[var(--text-faint)] hover:text-[var(--text-strong)] text-lg leading-none"
            >
              ×
            </button>
          </div>

          <div
            role="log"
            aria-live="polite"
            aria-label="Quick answers conversation"
            className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3"
          >
            {messages.length === 0 && (
              <div className="flex flex-col gap-2 text-xs text-[var(--text-faint)]">
                <p>
                  Answers are looked up in this portal&apos;s own price list, credit balances and
                  guide pages and matched to your question. No model is called and nothing you
                  type leaves the portal.
                </p>
                <p>
                  For example: &quot;Is there a cheaper model that codes well?&quot;, &quot;Do we
                  have any free API credits?&quot;, &quot;How do I get a proxy key?&quot;
                </p>
              </div>
            )}
            {messages.map((m, i) => (
              <div
                key={i}
                className={`max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-wrap ${
 m.role === "user"
                    ? "self-end bg-[var(--accent)] text-white hover:opacity-90 transition-opacity"
                    : "self-start bg-[var(--surface-muted)]"
                }`}
              >
                {m.content}
              </div>
            ))}
            {loading && (
              <div className="self-start text-xs text-[var(--text-faint)]">
                Looking it up…
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="p-3 border-t border-[var(--border)] flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSend();
              }}
              placeholder="Ask a question"
              className="flex-1 rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-1.5 text-sm"
            />
            <button
              type="button"
              onClick={handleSend}
              disabled={loading || !input.trim()}
              className="rounded-lg bg-[var(--accent)] text-white hover:opacity-90 transition-opacity px-3 py-1.5 text-sm font-medium disabled:opacity-40"
            >
              Send
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-14 h-14 rounded-full bg-[var(--accent)] text-white shadow-[var(--shadow-md)] flex items-center justify-center hover:bg-[var(--accent-hover)]"
        aria-expanded={open}
        aria-label={open ? "Close quick answers" : "Open quick answers"}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 14.5a2 2 0 0 1-2 2H8l-4 3.5v-14a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2Z" />
        </svg>
      </button>
    </div>
  );
}
