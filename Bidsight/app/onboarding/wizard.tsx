"use client";

import { useState } from "react";
import { Help } from "../components/ui";

/**
 * Setup wizard.
 *
 * One principle: **ask for nothing the company does not already have.** Telling
 * someone to write markdown, weight six criteria, or compose keyword patterns is
 * where most of them stop. Uploading the track record they already keep should
 * be the whole of it.
 *
 * Four steps because finding a file takes time. Each step saves, so leaving to
 * look for the spreadsheet does not mean starting again.
 */

type Preset = {
  id: string;
  label: string;
  hint: string;
  avoidTypes: { type: string; why: string }[];
  keywords: string[];
};

type TenantInfo = {
  id: string;
  name: string;
  status: string;
  preset: string;
  profileMd: string | null;
  criteriaMd: string | null;
};

const STEPS = ["Company", "Scoring", "Track record", "Confirm"] as const;

/**
 * Which columns move the score.
 *
 * "Upload your track record" on its own gets a list of engagement names, which
 * leaves the track-record criterion with nothing but a title to compare. Saying
 * which column does what gets those columns filled in.
 */
const TRACK_COLUMNS = [
  {
    col: "Buying authority",
    weight: "Highest",
    why: "A repeat engagement with the same authority is the condition for full marks. Write the authority's name as it appears on the tender.",
  },
  {
    col: "Engagement",
    weight: "High",
    why: "Used to judge whether the work is the same kind as ours. Use the full contract name rather than a short form.",
  },
  {
    col: "Contract value",
    weight: "High",
    why: "Evidence that we have delivered at this size, which feeds the contract-value and overall criteria.",
  },
  { col: "Year", weight: "Medium", why: "Recent work counts for more. A year on its own is enough." },
  {
    col: "Role",
    weight: "Medium",
    why: "Lead or consortium member. With a share, the extent of the experience is exact.",
  },
  {
    col: "Key outcome",
    weight: "Small but useful",
    why: "One line with a number in it is enough (40 companies supported, 12 investor rounds). It goes straight into proposals too.",
  },
] as const;

export default function OnboardingWizard({
  tenant: initialTenant,
  presets,
}: {
  tenant: TenantInfo;
  presets: Preset[];
}) {
  const [step, setStep] = useState(0);
  const [tenant, setTenant] = useState(initialTenant);
  const [name, setName] = useState(initialTenant.name);
  const [preset, setPreset] = useState(initialTenant.preset);
  /**
   * Only the **ends** of each scale are asked for.
   *
   * Six criteria by five rows is thirty cells, and asking a new workspace to
   * fill them is where it stops. What anyone actually knows is "this is ideal,
   * this is unworkable"; the steps between are interpolated, shown as a table on
   * the next step, and editable from settings.
   */
  const [ends, setEnds] = useState<Record<string, { best: string; worst: string }>>({
    deadline: { best: "", worst: "" },
    budget: { best: "", worst: "" },
    staff: { best: "", worst: "" },
  });
  const [extraAvoid, setExtraAvoid] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pasted, setPasted] = useState("");
  const [profileMd, setProfileMd] = useState(initialTenant.profileMd ?? "");
  const [criteriaMd, setCriteriaMd] = useState(initialTenant.criteriaMd ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const chosen = presets.find((p) => p.id === preset) ?? presets[0];

  async function saveStep1() {
    setError(null);
    setBusy("Saving…");
    try {
      const res = await fetch("/api/onboarding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, preset }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not save");
      setTenant(json.tenant);
      setStep(1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  /**
   * Send the ends and get the completed table back.
   *
   * Saving and generating happen together on purpose: split apart, the table on
   * screen and the numbers used for scoring could differ, and nobody would spot
   * it.
   */
  async function saveScoring() {
    setError(null);
    setNote(null);
    setBusy("Building the rubric…");
    try {
      const res = await fetch("/api/onboarding?action=criteria", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset, ends, extraAvoid }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not build the rubric");
      setCriteriaMd(json.criteriaMd);
      // Say which rows came from defaults rather than presenting them as chosen.
      if (json.filledFromDefaults?.length) {
        setNote(
          `Standard public-sector bands were used for: ${json.filledFromDefaults.join(", ")}. You can change them in settings.`,
        );
      }
      setStep(2);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function generateProfile() {
    setError(null);
    setNote(null);
    setBusy("Reading the track record…");
    try {
      const form = new FormData();
      if (file) form.set("file", file);
      if (pasted.trim()) form.set("text", pasted);
      form.set("description", description);

      const res = await fetch("/api/onboarding?action=profile", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not read that");

      setProfileMd(json.profileMd);
      setNote(
        `${json.note} → ${json.projectCount} engagement${json.projectCount === 1 ? "" : "s"} recorded.` +
          (json.unreadable ? ` ${json.unreadable}` : ""),
      );
      setStep(3);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function complete() {
    setError(null);
    setBusy("Finishing…");
    try {
      // Save the edits before completing. The other order risks screening
      // starting against text that has not been stored yet.
      const save = await fetch("/api/onboarding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileMd, criteriaMd }),
      });
      if (!save.ok) throw new Error((await save.json()).error ?? "Could not save");

      const res = await fetch("/api/onboarding?action=complete", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not finish");
      window.location.href = "/";
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-12">
      <header className="mb-8">
        <h1 className="text-2xl font-medium text-ink-900">Set up {tenant.name}</h1>
        <p className="mt-1.5 text-sm text-ink-500">
          Define what a tender worth bidding on looks like. Four steps.
        </p>
      </header>

      <ol className="mb-8 flex gap-2">
        {STEPS.map((label, i) => (
          <li
            key={label}
            className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold ${
              i === step
                ? "border-brand-500 bg-brand-50 text-brand-700"
                : i < step
                  ? "border-ink-200 bg-surface text-ink-500"
                  : "border-ink-100 bg-ink-50 text-ink-300"
            }`}
          >
            {i + 1}. {label}
            
          </li>
        ))}
      </ol>

      {error && (
        <p
          className="mb-5 rounded-lg border px-4 py-3 text-sm"
          style={{
            borderColor: "var(--color-danger)",
            background: "var(--color-danger-tint)",
            color: "var(--color-danger-text)",
          }}
        >
          {error}
        </p>
      )}
      {note && (
        <p className="mb-5 rounded-lg border border-ink-200 bg-ink-50 px-4 py-3 text-sm text-ink-600">
          {note}
        </p>
      )}

      {step === 0 && (
        <section className="space-y-6">
          <Field
            label={
              <>
                Company name{" "}
                <Help
                  text={
                    "Used across the interface and in export filenames.\n\n" +
                    "It also informs whether a tender is judged to suit this company, so the full registered name beats an abbreviation."
                  }
                />
              </>
            }
            hint="Appears on screen and in export filenames"
          >
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm"
              placeholder="e.g. Harlowe Systems Ltd"
            />
          </Field>

          <Field
            label={
              <>
                Sector{" "}
                <Help
                  wide
                  text={
                    "Three things follow from this.\n\n" +
                    "· what counts as our kind of work\n" +
                    "· what the headcount, on-site and track-record criteria mean\n" +
                    "· the starting keywords and exclusions\n\n" +
                    "It is only a starting point — everything is editable in the next steps and in settings."
                  }
                />
              </>
            }
            hint="Sets what the criteria mean and which tenders are excluded. Changeable later"
          >
            <div className="space-y-2">
              {presets.map((p) => (
                <label
                  key={p.id}
                  className={`flex cursor-pointer gap-3 rounded-lg border p-3 transition ${
                    preset === p.id ? "border-brand-500 bg-brand-50" : "border-ink-200 hover:border-ink-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="preset"
                    checked={preset === p.id}
                    onChange={() => setPreset(p.id)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="block text-sm font-semibold text-ink-800">{p.label}</span>
                    <span className="block text-xs text-ink-500">{p.hint}</span>
                    <span className="mt-1 block text-[12px] text-ink-500">
                      Keywords: {p.keywords.join(" · ")}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </Field>

          <button
            onClick={saveStep1}
            disabled={!name.trim() || !!busy}
            title="Save and continue to scoring"
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-on-solid disabled:bg-ink-300"
          >
            {busy ?? "Next — scoring"}
          </button>
        </section>
      )}

      {/* ══ Scoring — the ends only ═══════════════════════════ */}
      {step === 1 && (
        <section className="space-y-6">
          <div className="rounded-lg border border-ink-200 bg-ink-50 p-4 text-sm text-ink-600">
            <p className="font-semibold text-ink-800">What this step sets</p>
            <p className="mt-1.5">
              Tenders are scored on <b>six criteria × 5 points = 30</b>. Only the{" "}
              <b>three measured numerically</b> are set here — say what a 5 and a 1 look like and
              the rows between are filled in.
            </p>
            <p className="mt-1.5 text-xs text-ink-500">
              Leaving them blank is fine — standard public-sector bands are used. The other three
              criteria (on-site, track record, overall) come from the sector, and the finished
              rubric is shown on the last step. Everything is editable in settings.
            </p>
          </div>

          {(
            [
              ["deadline", "Submission window", "How many days before closing is comfortable", "e.g. 14 days", "e.g. 3 days"],
              ["budget", "Contract value", "What size of contract suits us", "e.g. $600K", "e.g. $30K"],
              ["staff", "Dedicated headcount", "How many people the tender demands", "e.g. 1", "e.g. 5"],
            ] as const
          ).map(([key, label, hint, phBest, phWorst]) => (
            <div key={key}>
              <p className="text-sm font-semibold text-ink-800">{label}</p>
              <p className="mb-2 text-xs text-ink-500">{hint}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-ink-600">
                    5 — ideal
                  </span>
                  <input
                    value={ends[key].best}
                    onChange={(e) => setEnds({ ...ends, [key]: { ...ends[key], best: e.target.value } })}
                    placeholder={phBest}
                    className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-ink-600">
                    1 — unworkable
                  </span>
                  <input
                    value={ends[key].worst}
                    onChange={(e) => setEnds({ ...ends, [key]: { ...ends[key], worst: e.target.value } })}
                    placeholder={phWorst}
                    className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm"
                  />
                </label>
              </div>
            </div>
          ))}

          <Field
            label={
              <>
                Tenders to exclude{" "}
                <Help
                  wide
                  text={
                    `Default exclusions for ${chosen?.label ?? "this sector"}: ${(chosen?.avoidTypes ?? []).map((a) => a.type).join(", ")}\n\n` +
                    "Whatever you write here goes into the rubric verbatim and is applied during screening."
                  }
                />
              </>
            }
            hint="Plain sentences are fine"
          >
            <textarea
              value={extraAvoid}
              onChange={(e) => setExtraAvoid(e.target.value)}
              rows={3}
              placeholder="e.g. Exclude anything requiring permanent presence outside the region. Exclude anything where a consortium is mandatory."
              className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm"
            />
          </Field>

          <div className="flex gap-2">
            <button
              onClick={saveScoring}
              disabled={!!busy}
              title="Build the scoring tables from the ends you gave"
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-on-solid disabled:bg-ink-300"
            >
              {busy ?? "Next — track record"}
            </button>
            <button
              onClick={() => setStep(0)}
              disabled={!!busy}
              className="rounded-lg border border-ink-200 px-4 py-2 text-sm font-semibold text-ink-500"
            >
              Back
            </button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="space-y-6">
          <div className="rounded-lg border border-ink-200 bg-ink-50 p-4 text-sm text-ink-600">
            <p className="font-semibold text-ink-800">Why the track record matters</p>
            <p className="mt-1.5">
              Five of the thirty points are <b>relevant track record</b>. Without evidence of
              &ldquo;have we done work like this&rdquo;, those five points are{" "}
              <b>dropped from scoring entirely.</b> A repeat engagement with the same buying
              authority carries the most weight.
            </p>
            <p className="mt-1.5 text-xs text-ink-500">
              Names, contact details and other personal data are not carried across — only
              engagement-level information.
            </p>
          </div>

          <div className="rounded-lg border border-ink-200 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm font-semibold text-ink-800">Which columns change the score</p>
              <a
                href="/api/onboarding?action=sample"
                className="ml-auto rounded-lg border border-ink-200 bg-surface px-3 py-1.5 text-xs font-semibold text-ink-700 transition hover:border-ink-300 hover:bg-ink-50"
                title="Download a blank spreadsheet with these columns"
              >
                ↓ Blank template (.xlsx)
              </a>
            </div>
            <p className="mt-1.5 text-xs text-ink-500">
              Upload the sheet you already use — the column names do not have to match. Below are
              the fields that <b>make the score more accurate</b> when present.
            </p>
            <div className="thin-scroll mt-3 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead className="text-ink-500">
                  <tr>
                    <th className="pb-1.5 pr-3 font-semibold">Column</th>
                    <th className="pb-1.5 pr-3 font-semibold">Weight</th>
                    <th className="pb-1.5 font-semibold">Why</th>
                  </tr>
                </thead>
                <tbody>
                  {TRACK_COLUMNS.map((c) => (
                    <tr key={c.col} className="border-t border-ink-100 align-top">
                      <td className="whitespace-nowrap py-2 pr-3 font-semibold text-ink-800">
                        {c.col}
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3 text-ink-500">{c.weight}</td>
                      <td className="py-2 leading-relaxed text-ink-600">{c.why}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 border-t border-ink-100 pt-2.5 text-[12px] leading-relaxed text-ink-500">
              <b className="text-ink-700">How many?</b> Ten to thirty engagements over the last
              three to five years is plenty. <b>Ten representative ones</b> beat an attempt at
              everything that never gets uploaded. Do include older work for authorities you have
              worked with twice — that is what full marks depend on.
            </p>
          </div>

          <Field label="Track record file" hint="Spreadsheet (.xlsx), CSV or plain text. Up to 8 MB">
            <input
              type="file"
              accept=".xlsx,.xlsm,.csv,.tsv,.txt,.md"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-ink-600 file:mr-3 file:rounded-lg file:border-0 file:bg-ink-100 file:px-3 file:py-2 file:text-sm file:font-semibold"
            />
          </Field>

          <Field label="Or paste it" hint="No file? Copy the table straight in">
            <textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={5}
              placeholder={"Buying authority\tEngagement\tYear\nMeridian Enterprise Agency\tNational Founder Accelerator\t2026"}
              className="w-full rounded-lg border border-ink-200 px-3 py-2 font-mono text-xs"
            />
          </Field>

          <Field label="About the company (optional)" hint="Anything the track record does not show">
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-ink-200 px-3 py-2 text-sm"
            />
          </Field>

          <div className="flex gap-2">
            <button
              onClick={generateProfile}
              disabled={(!file && !pasted.trim()) || !!busy}
              title="Read what you uploaded and assemble a profile you can then edit"
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-on-solid disabled:bg-ink-300"
            >
              {busy ?? "Build the profile"}
            </button>
            <button
              onClick={() => setStep(3)}
              disabled={!!busy}
              className="rounded-lg border border-ink-200 px-4 py-2 text-sm font-semibold text-ink-500"
              title="The track-record criterion will be excluded from scoring"
            >
              Skip for now
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="space-y-6">
          <div className="rounded-lg border border-ink-200 bg-ink-50 p-4 text-sm text-ink-600">
            These two documents are <b>what screening reads.</b> Read them and correct anything
            wrong. Both stay editable in settings.
          </div>

          <Field
            label="Company profile (evidence for track record)"
            hint={profileMd.trim() ? undefined : "Empty means the track-record criterion is excluded from scoring"}
          >
            <textarea
              value={profileMd}
              onChange={(e) => setProfileMd(e.target.value)}
              rows={14}
              className="w-full rounded-lg border border-ink-200 px-3 py-2 font-mono text-xs"
            />
          </Field>

          <Field label="Scoring rubric (30 points)" hint="A draft built from the sector preset">
            <textarea
              value={criteriaMd}
              onChange={(e) => setCriteriaMd(e.target.value)}
              rows={14}
              className="w-full rounded-lg border border-ink-200 px-3 py-2 font-mono text-xs"
            />
          </Field>

          <div className="flex gap-2">
            <button
              onClick={complete}
              disabled={!!busy}
              title="Save and open the tender list. Tenders will be screened against this"
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-on-solid disabled:bg-ink-300"
            >
              {busy ?? "Finish setup"}
            </button>
            <button
              onClick={() => setStep(2)}
              disabled={!!busy}
              title="Back to the track record step. Nothing you have written is lost"
              className="rounded-lg border border-ink-200 px-4 py-2 text-sm font-semibold text-ink-500"
            >
              Back
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  /** A node rather than a string so a help marker can be attached. */
  label: React.ReactNode;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1.5 flex items-center gap-1 text-sm font-semibold text-ink-800">
        {label}
      </label>
      {hint && <p className="mb-2 text-xs text-ink-500">{hint}</p>}
      {children}
    </div>
  );
}
