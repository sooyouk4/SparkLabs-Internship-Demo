/**
 * Parse a pasted list of companies into workspaces.
 *
 * Registering companies one form at a time is pure retyping — the list already
 * exists in a spreadsheet or a document somewhere, and retyping it introduces
 * typos. So the list is pasted in as it stands: tab-separated from a
 * spreadsheet, comma-separated from anywhere else, both accepted.
 *
 * Parse leniently, report strictly. One bad line does not stop the rest, and
 * the failures come back with **which line and why** — "9 of 12 succeeded"
 * means starting over to find the other three.
 */

import { PRESETS, type PresetId } from "@/lib/presets";

export type ParsedRow = {
  /** 1-based line number, needed to point at a failure. */
  line: number;
  raw: string;
  name: string;
  id: string;
  preset: PresetId;
  /** Why this line is unusable. Present means it is not registered. */
  error?: string;
};

/**
 * Work out the sector from whatever a person wrote.
 *
 * A list will mix "SI", "software", "dev" and "systems" for the same thing.
 * An unrecognised value is not an error — it falls back to the default, because
 * the sector can be changed later and blocking registration over it helps
 * nobody.
 */
const PRESET_ALIASES: Record<PresetId, string[]> = {
  accelerator: ["accelerator", "acceleration", "startup", "incubator", "incubation", "venture", "ac"],
  systems: ["systems", "si", "software", "sw", "it", "dev", "integration", "platform", "tech"],
  marketing: ["marketing", "comms", "communications", "advertising", "agency", "creative", "media"],
  research: ["research", "consulting", "consultancy", "policy", "analysis", "survey"],
  training: ["training", "education", "academy", "bootcamp", "skills", "workforce"],
};

export function resolvePreset(input: string | undefined): PresetId {
  const s = (input ?? "").trim().toLowerCase().replace(/\s+/g, "");
  if (!s) return "accelerator";
  for (const preset of PRESETS) {
    if (preset.id === s) return preset.id;
    if (PRESET_ALIASES[preset.id].some((a) => s.includes(a))) return preset.id;
  }
  return "accelerator";
}

/**
 * Build an id from the name.
 *
 * Auto-numbering (`company-1`, `company-2`) is deliberately avoided — the id
 * ends up in exported filenames, and nobody can tell which company
 * `export-company-3.xlsx` belongs to. A name-derived id is at least readable.
 */
function autoId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

const ID_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;

/**
 * One company per line: `name, id, sector` — the last two optional. Tabs or
 * commas both work, and a header row is skipped.
 */
export function parseTenantList(text: string): ParsedRow[] {
  const lines = text.split(/\r?\n/);
  const rows: ParsedRow[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw) continue;

    // A tab means it came from a spreadsheet. Prefer it, because a comma can
    // sit inside a company name ("Acme, Inc.") and splitting on it would break
    // the name in half.
    const parts = (raw.includes("\t") ? raw.split("\t") : raw.split(",")).map((s) => s.trim());

    // **Blank fields in the middle are kept.** Stripping them shifts every
    // later column left, so `Acme, , systems` puts the sector into the id
    // field. Registration then succeeds with a nonsense id and nobody notices
    // until an export filename looks wrong. Only trailing blanks are dropped.
    while (parts.length > 1 && parts[parts.length - 1] === "") parts.pop();

    const name = parts[0] ?? "";

    if (i === 0 && /^(name|company|company name)$/i.test(name)) continue;

    const row: ParsedRow = {
      line: i + 1,
      raw,
      name,
      id: (parts[1] ?? "").trim().toLowerCase(),
      preset: resolvePreset(parts[2]),
    };

    if (!name || name.length < 2) {
      row.error = "no company name";
    } else if (name.length > 60) {
      row.error = "company name too long (60 characters max)";
    } else {
      if (!row.id) row.id = autoId(name);
      if (!ID_RE.test(row.id)) {
        row.error = "give an id explicitly (letters, digits and hyphens, 2–40 characters), e.g. `Acme Ltd, acme, systems`";
      } else if (seen.has(row.id)) {
        row.error = `the id ${row.id} is already used above`;
      } else {
        seen.add(row.id);
      }
    }

    rows.push(row);
  }

  return rows;
}

/** Loose comparison for names — punctuation and suffixes vary between sources. */
export function companyKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/[(),.]/g, "")
    .replace(/\b(ltd|limited|llp|inc|plc|gmbh|co)\b/g, "")
    .replace(/\s+/g, "");
}
