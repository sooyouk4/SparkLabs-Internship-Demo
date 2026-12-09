"use client";

import { useState } from "react";
import type { KeywordWithStats } from "@/lib/store";
import type { KeywordTier } from "@/lib/keywords";
import { Select } from "../components/ui";

/**
 * Intake keywords.
 *
 * These decide what the tool collects. That list used to live only in source,
 * so whoever ran the screening (1) could not see what was being collected and
 * (2) had to ask a developer and wait for a deploy to add a word.
 *
 * So this screen does two things:
 *  - **shows** what is being collected, and how many open tenders each word is
 *    currently catching
 *  - **changes** it — add, remove, or switch one off for a while
 *
 * The tier is exposed deliberately. Without knowing why some words force a
 * tender onto the review list and others do not, the results look arbitrary and
 * people stop trusting the tool.
 */
const TIERS: { value: KeywordTier; label: string }[] = [
  { value: "strong", label: "Core — always reviewed" },
  { value: "broad", label: "Broad — screener decides" },
];

type Flash = { tone: "ok" | "error"; text: string } | null;

export default function KeywordSettings({ initial }: { initial: KeywordWithStats[] }) {
  const [keywords, setKeywords] = useState(initial);
  const [term, setTerm] = useState("");
  const [tier, setTier] = useState<KeywordTier>("strong");
  const [aliases, setAliases] = useState("");
  const [flash, setFlash] = useState<Flash>(null);
  const [busy, setBusy] = useState(false);

  /**
   * Every change replaces the list with what the server returned. Updating
   * optimistically would show a save that did not happen.
   */
  async function send(init: RequestInit & { url?: string }) {
    setBusy(true);
    setFlash(null);
    try {
      const res = await fetch(init.url ?? "/api/keywords", init);
      const json = await res.json();
      if (!res.ok) {
        setFlash({ tone: "error", text: json.error ?? "Could not save" });
        return false;
      }
      if (json.keywords) setKeywords(json.keywords);
      return true;
    } catch (e) {
      setFlash({ tone: "error", text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    const t = term.trim();
    if (!t) return;
    const ok = await send({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ term: t, tier, aliases }),
    });
    if (ok) {
      setTerm("");
      setAliases("");
      setFlash({ tone: "ok", text: `Added "${t}" — it applies from the next intake run` });
    }
  }

  async function toggle(k: KeywordWithStats) {
    await send({
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ term: k.term, enabled: !k.enabled }),
    });
  }

  async function remove(k: KeywordWithStats) {
    // Deleting cannot be undone, and tenders that matched stop arriving. Say how
    // many are affected and confirm.
    const msg =
      k.liveCount > 0
        ? `Delete "${k.term}"?\n\nIt currently matches ${k.liveCount} open tender${k.liveCount === 1 ? "" : "s"}. After deletion this word will not collect anything.\n\nTo pause it instead, use Disable.`
        : `Delete "${k.term}"? This word will no longer collect anything.`;
    if (!confirm(msg)) return;
    const ok = await send({ method: "DELETE", url: `/api/keywords?term=${encodeURIComponent(k.term)}` });
    if (ok) setFlash({ tone: "ok", text: `Deleted "${k.term}"` });
  }

  const strong = keywords.filter((k) => k.tier === "strong");
  const broad = keywords.filter((k) => k.tier === "broad");
  const liveTotal = keywords.filter((k) => k.enabled).length;

  /*
    Full width, so the cards drop their rounded corners and use edge-to-edge
    rules instead — rounded corners without side margins read as clipped.
    Padding keeps the text off the edge.
  */
  const band = "border-y border-ink-200 bg-surface px-6 py-5";

  return (
    <div className="space-y-5">
      {/* ── What this screen changes ── */}
      <section className={band}>
        <h2 className="mb-2 text-[13px] font-medium text-ink-900">
          Collecting on <span className="tnum">{liveTotal}</span> keyword
          {liveTotal === 1 ? "" : "s"}
        </h2>
        <p className="prose-body text-[13px] text-ink-600">
          Intake sweeps every services tender in the date range, then runs a{" "}
          <b>title search for each of these words</b> as a second pass. The second pass exists
          because the sweep can be truncated by the portal&rsquo;s response limit. Only tenders
          matching one of these words go on to screening.
        </p>
        <p className="prose-body mt-2.5 text-[13px] text-ink-600">
          Changes apply <b>from the next intake run</b>. Tenders already collected do not
          retroactively appear or disappear.
        </p>
      </section>

      {/* ── Add ── */}
      <section className={band}>
        <h2 className="mb-3 text-[13px] font-medium text-ink-900">Add a keyword</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-[160px] flex-1">
            <span className="mb-1 block text-[12px] font-medium text-ink-500">
              Word
            </span>
            <input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="e.g. accelerator"
              className="w-full rounded-lg border border-ink-200 px-2.5 py-2 text-[13px] transition placeholder:text-ink-500 hover:border-ink-300 focus:border-brand-500"
            />
          </label>
          <label className="min-w-[200px]">
            <span className="mb-1 block text-[12px] font-medium text-ink-500">
              Tier
            </span>
            <Select
              value={tier}
              onChange={(v) => setTier(v as KeywordTier)}
              options={TIERS}
              className="w-[220px]"
            />
          </label>
          <label className="min-w-[220px] flex-[2]">
            <span className="mb-1 block text-[12px] font-medium text-ink-500">
              Treat these as the same word (comma separated, optional)
            </span>
            <input
              value={aliases}
              onChange={(e) => setAliases(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="acceleration, accelerating"
              className="w-full rounded-lg border border-ink-200 px-2.5 py-2 text-[13px] transition placeholder:text-ink-500 hover:border-ink-300 focus:border-brand-500"
            />
          </label>
          <button
            onClick={add}
            disabled={busy || !term.trim()}
            className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-on-solid transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-ink-300"
          >
            {busy ? "Saving…" : "Add"}
          </button>
        </div>
        <p className="mt-2.5 text-[12px] leading-relaxed text-ink-500">
          Spacing, hyphens and case are ignored — <b>startup</b> alone catches &ldquo;start-up&rdquo;
          and &ldquo;Start Up&rdquo;. Only genuinely different spellings need listing above.
        </p>
        <div role={flash?.tone === "error" ? "alert" : "status"} aria-live="polite">
        {flash && (
          <p
            className={`mt-2 text-[12px] font-semibold ${
              flash.tone === "error" ? "text-[var(--color-danger-text)]" : "text-[var(--color-s5-text)]"
            }`}
          >
            {flash.text}
          </p>
        )}
        </div>
      </section>

      <TierGroup
        title="Core keywords"
        help="If one of these is in the title, the tender stays on the review list even when the screener wants to drop it. Missing a real opportunity costs more than carrying a false positive."
        keywords={strong}
        busy={busy}
        onToggle={toggle}
        onRemove={remove}
      />

      <TierGroup
        title="Broad keywords"
        help="These guarantee collection only; whether the tender is in scope is left to the screener. Treating a word like 'global' as core once filled the review list with school trips and tax filings."
        keywords={broad}
        busy={busy}
        onToggle={toggle}
        onRemove={remove}
      />
    </div>
  );
}

function TierGroup({
  title,
  help,
  keywords,
  busy,
  onToggle,
  onRemove,
}: {
  title: string;
  help: string;
  keywords: KeywordWithStats[];
  busy: boolean;
  onToggle: (k: KeywordWithStats) => void;
  onRemove: (k: KeywordWithStats) => void;
}) {
  return (
    <section>
      <h2 className="px-6 text-[13px] font-medium text-ink-900">
        {title} <span className="tnum font-medium text-ink-500">{keywords.length}</span>
      </h2>
      <p className="prose-body mb-2.5 mt-1 px-6 text-[12px] text-ink-500">{help}</p>

      {keywords.length === 0 ? (
        <p className="border-y border-ink-200 bg-surface px-6 py-5 text-[13px] text-ink-500">
          None yet.
        </p>
      ) : (
        <ul className="divide-y divide-ink-100 border-y border-ink-200 bg-surface">
          {keywords.map((k) => (
            <li
              key={k.term}
              className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-3 ${
                k.enabled ? "" : "bg-ink-50"
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[14px] font-medium ${
                      k.enabled ? "text-ink-900" : "text-ink-500 line-through"
                    }`}
                  >
                    {k.term}
                  </span>
                  {!k.enabled && (
                    <span className="rounded-md bg-ink-200 px-1.5 py-0.5 text-[12px] font-medium text-ink-600">
                      disabled
                    </span>
                  )}
                </div>
                {k.aliases.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {k.aliases.map((a) => (
                      <span
                        key={a}
                        title="Treated as the same word"
                        className="rounded bg-ink-100 px-1.5 py-0.5 text-[12px] text-ink-500"
                      >
                        {a}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Is this word doing any work? A zero here means it can go. */}
              <div className="w-[104px] text-right">
                {k.liveCount < 0 ? (
                  // Never show an unknown as zero — it reads as "catches nothing".
                  <div className="text-[13px] font-medium text-ink-500">—</div>
                ) : (
                  <div className="tnum text-[14px] font-semibold text-ink-800">{k.liveCount}</div>
                )}
                <div className="text-[12px] text-ink-500">open tenders</div>
              </div>

              <div className="flex gap-1.5">
                <button
                  onClick={() => onToggle(k)}
                  disabled={busy}
                  title={
                    k.enabled
                      ? "Pause without deleting — switch it back on at any time"
                      : "Use it for intake again"
                  }
                  className="rounded-lg border border-ink-200 px-2.5 py-1.5 text-[12px] font-semibold text-ink-600 transition hover:border-ink-300 hover:bg-ink-50 hover:text-ink-900 disabled:opacity-50"
                >
                  {k.enabled ? "Disable" : "Enable"}
                </button>
                <button
                  onClick={() => onRemove(k)}
                  disabled={busy}
                  className="rounded-lg border border-ink-200 px-2.5 py-1.5 text-[12px] font-semibold text-ink-500 transition hover:border-[var(--color-danger)] hover:bg-[var(--color-danger-tint)] hover:text-[var(--color-danger-text)] disabled:opacity-50"
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
