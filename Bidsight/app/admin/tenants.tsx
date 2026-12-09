"use client";

import { useState } from "react";
import Link from "next/link";
import PageHeader, { BackToDashboard } from "../components/page-header";
import { Help, Select } from "../components/ui";

/**
 * Registering and maintaining portfolio companies.
 *
 * Two ways in, because both happen. One at a time when a company is added, and
 * a pasted list when the register already exists somewhere else — which it
 * usually does. Retyping it is waste, and retyping introduces typos.
 */

export type TenantSummary = {
  id: string;
  name: string;
  status: "onboarding" | "active" | "suspended";
  preset: string;
  sectors: string[];
  hasProfile: boolean;
  hasPlan: boolean;
  onboardedAt: string | null;
  createdAt: string;
};

type Preset = { id: string; label: string };
type Flash = { tone: "ok" | "error"; text: string } | null;

const STATUS_LABEL: Record<string, string> = {
  onboarding: "Setting up",
  active: "Active",
  suspended: "Suspended",
};

const STATUS_OPTIONS = [
  { value: "onboarding", label: "Setting up" },
  { value: "active", label: "Active" },
  { value: "suspended", label: "Suspended" },
];

export default function TenantAdmin({
  initial,
  presets,
}: {
  initial: TenantSummary[];
  presets: Preset[];
}) {
  const [tenants, setTenants] = useState(initial);
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [preset, setPreset] = useState(presets[0]?.id ?? "accelerator");
  const [bulk, setBulk] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<Flash>(null);
  const [failures, setFailures] = useState<{ line: number; raw: string; error: string }[]>([]);

  async function send(init: RequestInit & { url?: string }) {
    setBusy(true);
    setFlash(null);
    try {
      const res = await fetch(init.url ?? "/api/tenants", init);
      const json = await res.json();
      if (!res.ok) {
        setFlash({ tone: "error", text: json.error ?? "Could not save" });
        return null;
      }
      if (json.tenants) setTenants(json.tenants);
      return json;
    } catch (e) {
      setFlash({ tone: "error", text: (e as Error).message });
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function addOne() {
    const n = name.trim();
    if (!n) return;
    const json = await send({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: n, id: id.trim(), preset }),
    });
    if (json) {
      setName("");
      setId("");
      setFailures([]);
      setFlash({ tone: "ok", text: `Registered ${n}. It starts in setup.` });
    }
  }

  async function addMany() {
    if (!bulk.trim()) return;
    const json = await send({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bulk }),
    });
    if (!json) return;
    // Report which lines failed and why, rather than "9 of 12 succeeded" —
    // otherwise finding the other three means starting over.
    setFailures(json.failed ?? []);
    setFlash({
      tone: (json.failed ?? []).length > 0 ? "error" : "ok",
      text:
        (json.failed ?? []).length > 0
          ? `Registered ${json.created.length}. ${json.failed.length} line(s) could not be used — see below.`
          : `Registered ${json.created.length} companies.`,
    });
    if ((json.failed ?? []).length === 0) setBulk("");
  }

  async function patch(t: TenantSummary, body: Record<string, unknown>) {
    await send({
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: t.id, ...body }),
    });
  }

  async function remove(t: TenantSummary) {
    // Not reversible, and it takes that company's screening, decisions and
    // keywords with it. Say so and confirm.
    if (
      !confirm(
        `Delete ${t.name}?\n\nIts screening results, decisions, comments, keywords and hand-off records go with it. Tenders and documents are shared and are left alone.\n\nThis cannot be undone.`,
      )
    ) {
      return;
    }
    const json = await send({ method: "DELETE", url: `/api/tenants?id=${encodeURIComponent(t.id)}` });
    if (json) setFlash({ tone: "ok", text: `Deleted ${t.name}.` });
  }

  const band = "border-y border-ink-200 bg-surface px-6 py-5";

  return (
    <div className="min-h-screen bg-ink-50">
      <PageHeader
        title="Companies"
        subtitle="Register and maintain the portfolio companies you screen for"
        right={
          <Link
            href="/portfolio"
            className="whitespace-nowrap rounded-lg border border-ink-200 bg-surface px-3 py-2 text-xs font-semibold text-ink-700 transition hover:border-ink-300 hover:bg-ink-50"
          >
            Matching
          </Link>
        }
      />

      <main id="main" tabIndex={-1} className="space-y-5 pb-24 pt-5">
        <div role={flash?.tone === "error" ? "alert" : "status"} aria-live="polite">
        {flash && (
          <p
            className="border-y px-6 py-3 text-[13px] font-semibold"
            style={
              flash.tone === "ok"
                ? {
                    borderColor: "var(--color-s5)",
                    background: "var(--color-s5-tint)",
                    color: "var(--color-s5-text)",
                  }
                : {
                    borderColor: "var(--color-danger)",
                    background: "var(--color-danger-tint)",
                    color: "var(--color-danger-text)",
                  }
            }
          >
            {flash.text}
          </p>
        )}
        </div>

        {failures.length > 0 && (
          <ul className="border-y border-ink-200 bg-surface px-6 py-4 text-[13px] text-ink-600">
            {failures.map((f) => (
              <li key={f.line} className="py-1">
                <b className="text-ink-800">Line {f.line}</b> — {f.error}
                <span className="ml-2 font-mono text-[12px] text-ink-500">{f.raw}</span>
              </li>
            ))}
          </ul>
        )}

        {/* ── One at a time ── */}
        <section className={band}>
          <h2 className="mb-3 flex items-center gap-1.5 text-[13px] font-medium text-ink-900">
            Add a company
            <Help
              wide
              text={
                "A new company starts in setup. Its sector preset seeds the intake keywords and the meaning of three scoring criteria; everything is editable afterwards.\n\n" +
                "The id appears in export filenames, so something readable is worth choosing."
              }
            />
          </h2>
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-[200px] flex-1">
              <span className="mb-1 block text-[12px] font-medium text-ink-500">
                Company name
              </span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addOne()}
                placeholder="e.g. Harlowe Systems"
                className="w-full rounded-lg border border-ink-200 px-2.5 py-2 text-[13px] transition placeholder:text-ink-500 hover:border-ink-300 focus:border-brand-500"
              />
            </label>
            <label className="min-w-[160px]">
              <span className="mb-1 block text-[12px] font-medium text-ink-500">
                Id (optional)
              </span>
              <input
                value={id}
                onChange={(e) => setId(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addOne()}
                placeholder="derived from the name"
                className="w-full rounded-lg border border-ink-200 px-2.5 py-2 text-[13px] transition placeholder:text-ink-500 hover:border-ink-300 focus:border-brand-500"
              />
            </label>
            <label className="min-w-[240px]">
              <span className="mb-1 block text-[12px] font-medium text-ink-500">
                Sector
              </span>
              <Select
                value={preset}
                onChange={setPreset}
                options={presets.map((p) => ({ value: p.id, label: p.label }))}
                className="w-[280px]"
              />
            </label>
            <button
              onClick={addOne}
              disabled={busy || !name.trim()}
              className="rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-on-solid transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-ink-300"
            >
              {busy ? "Saving…" : "Add"}
            </button>
          </div>
        </section>

        {/* ── Paste a list ── */}
        <section className={band}>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="flex items-center gap-1.5 text-[13px] font-medium text-ink-900">
              Import a list
              <Help
                wide
                text={
                  "Paste the register you already have. Tab-separated from a spreadsheet or comma-separated from anywhere else; a header row is skipped.\n\n" +
                  "One company per line: name, id, sector — the last two optional.\n\n" +
                  "A bad line does not stop the rest, and you are told which line failed and why."
                }
              />
            </h2>
            <button
              onClick={() => setBulkOpen(!bulkOpen)}
              className="ml-auto text-[12px] font-medium text-brand-700 hover:underline"
            >
              {bulkOpen ? "Hide" : "Show"}
            </button>
          </div>
          {bulkOpen && (
            <div className="animate-reveal mt-3">
              <textarea
                value={bulk}
                onChange={(e) => setBulk(e.target.value)}
                rows={6}
                spellCheck={false}
                placeholder={"Harlowe Systems\tharlowe-systems\tsoftware\nCalder Loop\t\taccelerator"}
                className="w-full rounded-lg border border-ink-200 px-3 py-2 font-mono text-xs leading-relaxed"
              />
              <button
                onClick={addMany}
                disabled={busy || !bulk.trim()}
                className="mt-2 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-on-solid transition hover:bg-brand-700 disabled:bg-ink-300"
              >
                {busy ? "Importing…" : "Import"}
              </button>
            </div>
          )}
        </section>

        {/* ── The register ── */}
        <section>
          <h2 className="px-6 text-[13px] font-medium text-ink-900">
            Registered <span className="tnum font-medium text-ink-500">{tenants.length}</span>
          </h2>
          <ul className="mt-2.5 divide-y divide-ink-100 border-y border-ink-200 bg-surface">
            {tenants.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-medium text-ink-900">{t.name}</span>
                    <span className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[12px] text-ink-500">
                      {t.id}
                    </span>
                    <span
                      className="rounded-md px-1.5 py-0.5 text-[12px] font-medium"
                      style={
                        t.status === "active"
                          ? { background: "var(--color-s5-tint)", color: "var(--color-s5-text)" }
                          : t.status === "suspended"
                            ? { background: "var(--color-s1-tint)", color: "var(--color-s1-text)" }
                            : { background: "var(--color-s3-tint)", color: "var(--color-s3-text)" }
                      }
                    >
                      {STATUS_LABEL[t.status]}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-500">
                    <span>{t.sectors.join(" · ") || "no sector tags"}</span>
                    <span title="A profile is what the track-record criterion is judged against">
                      profile {t.hasProfile ? "yes" : "none"}
                    </span>
                    <span title="A business plan gives matching this company's own vocabulary">
                      business plan {t.hasPlan ? "yes" : "none"}
                    </span>
                  </div>
                </div>

                <Select
                  value={t.preset}
                  ariaLabel={`Sector for ${t.name}`}
                  onChange={(v) => patch(t, { preset: v })}
                  options={presets.map((p) => ({ value: p.id, label: p.label }))}
                  className="w-[240px]"
                />
                <Select
                  value={t.status}
                  ariaLabel={`Status for ${t.name}`}
                  onChange={(v) => patch(t, { status: v })}
                  options={STATUS_OPTIONS}
                  className="w-[130px]"
                />
                <button
                  onClick={() => {
                    document.cookie = `bidsight_view=${encodeURIComponent(t.id)}; path=/; max-age=${60 * 60 * 24 * 30}`;
                    window.location.href = "/";
                  }}
                  title="Open the tender list through this company's rubric"
                  className="rounded-lg border border-ink-200 px-2.5 py-1.5 text-[12px] font-semibold text-ink-600 transition hover:border-ink-300 hover:bg-ink-50 hover:text-ink-900"
                >
                  View as
                </button>
                <button
                  onClick={() => remove(t)}
                  disabled={busy}
                  className="rounded-lg border border-ink-200 px-2.5 py-1.5 text-[12px] font-semibold text-ink-500 transition hover:border-[var(--color-danger)] hover:bg-[var(--color-danger-tint)] hover:text-[var(--color-danger-text)] disabled:opacity-50"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </section>

        <BackToDashboard />
      </main>
    </div>
  );
}
