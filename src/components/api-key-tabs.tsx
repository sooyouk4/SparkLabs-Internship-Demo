"use client";

import { Fragment, useState, type ReactNode } from "react";

type TabKey = "openrouter" | "anthropic" | "openai" | "gemini" | "resend";

export default function ApiKeyTabs({
  openRouterPanel,
  anthropicPanel,
  openaiPanel,
  geminiPanel,
  resendPanel,
}: {
  openRouterPanel: ReactNode;
  anthropicPanel: ReactNode;
  openaiPanel: ReactNode;
  geminiPanel: ReactNode;
  resendPanel: ReactNode;
}) {
  const [tab, setTab] = useState<TabKey>("openai");

  const tabs: { key: TabKey; label: string; panel: ReactNode }[] = [
    { key: "openai", label: "OpenAI", panel: openaiPanel },
    { key: "anthropic", label: "Anthropic", panel: anthropicPanel },
    { key: "gemini", label: "Gemini", panel: geminiPanel },
    { key: "resend", label: "Resend", panel: resendPanel },
    { key: "openrouter", label: "OpenRouter proxy keys", panel: openRouterPanel },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-1.5 border-b border-[var(--border)]">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t.key
                ? "border-[var(--accent)] text-[var(--accent)]"
                : "border-transparent text-[var(--text-muted)] hover:text-black dark:hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {/* The panels live in an array, so React validates them as a list. Keyed
          fragments satisfy that without introducing a wrapper element. */}
      {tabs
        .filter((t) => t.key === tab)
        .map((t) => (
          <Fragment key={t.key}>{t.panel}</Fragment>
        ))}
    </div>
  );
}
