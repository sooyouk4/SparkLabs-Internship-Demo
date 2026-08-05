"use client";

import { useMemo, useState, useTransition } from "react";
import { updateGuide } from "@/app/guide/actions";
import Button from "@/components/ui/Button";

type Item = { text: string; subItems: string[] };
type Block = { title: string | null; icon: string; items: Item[] };

function iconForTitle(title: string | null) {
  if (!title) return "🚀";
  if (title.includes("At a glance")) return "📋";
  if (title.includes("Start")) return "🚀";
  if (title.includes("Claude Code")) return "💻";
  if (title.includes("Claude")) return "💬";
  if (title.includes("OpenRouter")) return "🔑";
  return "📌";
}

function parseGuide(content: string): { blocks: Block[]; footnote: string | null } {
  const rawLines = content.split("\n");
  const blocks: Block[] = [];
  let footnote: string | null = null;
  let current: Block | null = null;

  for (const rawLine of rawLines) {
    const line = rawLine.replace(/\s+$/, "");
    if (!line.trim()) continue;

    const headerMatch = line.match(/^\[(.+)\]$/);
    if (headerMatch) {
      current = { title: headerMatch[1], icon: iconForTitle(headerMatch[1]), items: [] };
      blocks.push(current);
      continue;
    }

    if (line.trimStart().startsWith("※")) {
      footnote = line.trim();
      continue;
    }

    if (!current) {
      current = { title: null, icon: "🚀", items: [] };
      blocks.push(current);
    }

    const indent = rawLine.length - rawLine.trimStart().length;
    const trimmed = line.trim();
    const topLevelMatch = trimmed.match(/^(?:\d+\.|-)\s+(.*)$/);

    if (indent === 0 && topLevelMatch) {
      current.items.push({ text: topLevelMatch[1], subItems: [] });
      continue;
    }

    const lastItem = current.items[current.items.length - 1];
    if (!lastItem) {
      current.items.push({ text: trimmed, subItems: [] });
      continue;
    }

    const subMatch = trimmed.match(/^\d+\)\s+(.*)$/);
    if (indent > 0 && subMatch) {
      lastItem.subItems.push(subMatch[1]);
    } else if (indent > 0 && lastItem.subItems.length > 0) {
      lastItem.subItems[lastItem.subItems.length - 1] += ` ${trimmed}`;
    } else {
      lastItem.text += ` ${trimmed}`;
    }
  }

  return { blocks, footnote };
}

function GuideContentView({ content }: { content: string }) {
  const { blocks, footnote } = useMemo(() => parseGuide(content), [content]);

  if (blocks.length === 0) {
    return <div className="whitespace-pre-wrap text-sm leading-relaxed">{content}</div>;
  }

  return (
    <div className="flex flex-col gap-4">
      {blocks.map((block, i) => (
        <div
          key={i}
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-5"
        >
          {block.title && (
            <h3 className="flex items-center gap-2 text-sm font-semibold mb-3">
              <span>{block.icon}</span>
              {block.title}
            </h3>
          )}
          {block.title === "At a glance" ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-black/45 dark:text-white/45">
                    <th className="py-1.5 pr-4 font-medium">Service</th>
                    <th className="py-1.5 pr-4 font-medium">How to access</th>
                    <th className="py-1.5 font-medium">Owner</th>
                  </tr>
                </thead>
                <tbody>
                  {block.items.map((item, j) => {
                    const [name, how, contact] = item.text.split("|").map((s) => s.trim());
                    return (
                      <tr key={j} className="border-t border-[var(--border)]">
                        <td className="py-2 pr-4 font-medium whitespace-nowrap">{name}</td>
                        <td className="py-2 pr-4 text-[var(--text-strong)]">{how}</td>
                        <td className="py-2 text-[var(--text-muted)] whitespace-nowrap">{contact || "-"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
          <ul className="flex flex-col gap-2.5">
            {block.items.map((item, j) => (
              <li key={j} className="text-sm leading-relaxed">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 shrink-0 w-5 h-5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold flex items-center justify-center">
                    {j + 1}
                  </span>
                  <span className="text-black/80 dark:text-white/80">{item.text}</span>
                </div>
                {item.subItems.length > 0 && (
                  <ol className="mt-1.5 ml-7 flex flex-col gap-1">
                    {item.subItems.map((sub, k) => (
                      <li key={k} className="flex items-start gap-2 text-xs text-black/55 dark:text-white/55">
                        <span className="mt-0.5 shrink-0 tabular-nums">{k + 1})</span>
                        {sub}
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            ))}
          </ul>
          )}
        </div>
      ))}
      {footnote && (
        <p className="text-xs text-[var(--text-faint)] px-1">{footnote}</p>
      )}
    </div>
  );
}

export default function GuideEditor({
  initialContent,
  isAdmin,
}: {
  initialContent: string;
  isAdmin: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState(initialContent);
  const [draft, setDraft] = useState(initialContent);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSave() {
    setError(null);
    startTransition(async () => {
      const result = await updateGuide(draft);
      if (result.ok) {
        setContent(draft);
        setEditing(false);
      } else {
        setError(result.error);
      }
    });
  }

  if (editing) {
    return (
      <div className="flex flex-col gap-3">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          rows={20}
          className="w-full rounded-lg border border-[var(--border-strong)] bg-transparent focus:outline-none focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] transition-colors px-3 py-2 text-sm font-mono leading-relaxed"
        />
        {error && <p className="text-sm text-red-500">{error}</p>}
        <div className="flex gap-2">
          <Button type="button" variant="primary" onClick={handleSave} disabled={isPending}>
            Save
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setDraft(content);
              setEditing(false);
            }}
          >
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {isAdmin && (
        <Button type="button" variant="secondary" size="sm" className="self-end" onClick={() => setEditing(true)}>
          Edit
        </Button>
      )}
      <GuideContentView content={content} />
    </div>
  );
}
