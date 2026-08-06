// ============================================================================
//  local-parse.js — turn pasted or uploaded application text into team records.
//
//  The internal product sent this text to a model, which was genuinely useful:
//  every division formatted its spreadsheet differently and a model absorbed
//  that variation without anyone maintaining a column map.
//
//  The demo parses locally instead. It handles the two shapes that actually
//  covered most real uploads — a header row followed by data rows, and blocks of
//  "Field: value" lines separated by blank lines — and reports what it could not
//  place instead of guessing, which is what the review step downstream expects.
// ============================================================================

/** Column aliases → the field each one maps to. Compared case-insensitively. */
const FIELD_ALIASES = {
  company: ["company", "team", "startup", "company name", "team name", "organisation", "organization"],
  ceo: ["ceo", "founder", "representative", "contact name", "name", "lead"],
  email: ["email", "e-mail", "contact email", "mail"],
  phone: ["phone", "mobile", "tel", "telephone", "contact"],
  website: ["website", "url", "homepage", "site", "web"],
  sector: ["sector", "industry", "category", "tags", "vertical"],
  problem: ["problem", "pain point", "problem statement", "the problem"],
  solution: ["solution", "product", "what you do", "description", "the solution"],
  target: ["target", "customer", "target customer", "market", "target market"],
  history: ["history", "background", "team background", "founder background", "experience"],
  oneliner: ["oneliner", "one-liner", "one liner", "summary", "tagline", "pitch"],
  helpWanted: ["help", "help wanted", "support needed", "asks", "needs"],
};

const REQUIRED = ["company"];

const normKey = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[_*]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const FIELD_BY_ALIAS = (() => {
  const m = {};
  for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
    for (const a of aliases) m[normKey(a)] = field;
  }
  return m;
})();

function fieldFor(header) {
  const k = normKey(header);
  if (FIELD_BY_ALIAS[k]) return FIELD_BY_ALIAS[k];
  // Headers are often a question rather than a label ("What problem are you
  // solving?"), so fall back to a contained-alias match, longest alias first so
  // "target market" beats "market".
  const aliases = Object.keys(FIELD_BY_ALIAS).sort((a, b) => b.length - a.length);
  for (const a of aliases) if (k.includes(a)) return FIELD_BY_ALIAS[a];
  return null;
}

function splitRow(line) {
  if (line.includes("\t")) return line.split("\t");
  // Respect quoted commas so a description containing a comma survives.
  const out = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (c === "," && !q) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

const clean = (v) => String(v ?? "").replace(/^"|"$/g, "").trim();

function finalise(rec) {
  const item = {
    company: "",
    ceo: "",
    email: "",
    phone: "",
    website: "",
    problem: "",
    solution: "",
    target: "",
    history: "",
    oneliner: "",
    ...rec,
  };
  if (typeof item.sector === "string") {
    item.sector = item.sector.split(/[,;/·|]/).map((x) => x.trim()).filter(Boolean);
  }
  if (!Array.isArray(item.sector)) item.sector = [];
  if (typeof item.helpWanted === "string") {
    item.helpWanted = item.helpWanted.split(/[,;/·|]/).map((x) => x.trim()).filter(Boolean);
  }
  if (!Array.isArray(item.helpWanted)) item.helpWanted = [];
  item.helpVerified = item.helpWanted.length > 0;
  item.problemFull = item.problem;
  item.solutionFull = item.solution;
  item.targetFull = item.target;
  item.historyFull = item.history;
  item.imported = true;
  item.missingRequired = REQUIRED.filter((f) => !String(item[f] || "").trim());
  return item;
}

/** Header row + data rows. */
function parseTable(lines) {
  const headers = splitRow(lines[0]).map(clean);
  const mapped = headers.map(fieldFor);
  if (mapped.filter(Boolean).length < 2) return null;
  if (!mapped.includes("company")) return null;

  const items = [];
  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;
    const cells = splitRow(line);
    const rec = {};
    mapped.forEach((f, i) => {
      if (!f) return;
      const v = clean(cells[i]);
      if (v) rec[f] = rec[f] ? rec[f] + " " + v : v;
    });
    if (Object.keys(rec).length) items.push(finalise(rec));
  }
  return items.length ? items : null;
}

/** Blocks of "Field: value" lines, one block per team. */
function parseBlocks(text) {
  const blocks = text.split(/\n\s*\n/).filter((b) => b.trim());
  const items = [];
  for (const block of blocks) {
    const rec = {};
    let lastField = null;
    for (const line of block.split("\n")) {
      const m = line.match(/^\s*([^:]{1,60}?)\s*[::]\s*(.*)$/);
      if (m) {
        const f = fieldFor(m[1]);
        if (f) {
          rec[f] = rec[f] ? rec[f] + " " + clean(m[2]) : clean(m[2]);
          lastField = f;
          continue;
        }
      }
      // A continuation line belongs to whichever field was last opened.
      if (lastField && line.trim()) rec[lastField] += " " + line.trim();
    }
    if (rec.company) items.push(finalise(rec));
  }
  return items;
}

/**
 * Parse pasted text into team records.
 * Returns `{ items }` — the same shape the original endpoint returned, so the
 * duplicate-detection and review screens downstream did not change.
 */
export function parseBulkText(text) {
  const src = String(text || "").replace(/\r\n?/g, "\n").trim();
  if (!src) return { items: [] };

  const lines = src.split("\n").filter((l) => l.trim());
  const table = parseTable(lines);
  if (table) return { items: table };

  const blocks = parseBlocks(src);
  if (blocks.length) return { items: blocks };

  return { items: [] };
}
