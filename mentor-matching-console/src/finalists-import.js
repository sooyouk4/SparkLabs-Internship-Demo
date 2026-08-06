
const norm = (s) => String(s ?? "").replace(/\s+/g, "").toLowerCase();
const clean = (s) => String(s ?? "").replace(/\r\n/g, "\n").trim();

function excelDate(v) {
  if (v == null || v === "") return "";
  if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
  if (typeof v === "number" && v > 20000 && v < 60000) {
    const ms = Math.round((v - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return isNaN(d) ? "" : d.toISOString().slice(0, 10);
  }
  const s = clean(v);
  const m = s.match(/(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})/);
  if (m) return `${m[1]}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
  return s.slice(0, 40);
}

function findHeaderRow(rows) {
  for (let i = 0; i < Math.min(rows.length, 12); i++) {
    const cells = (rows[i] || []).map(norm);
    if (cells.some(c => c === "team" || c === "teamname" || c === "company" || c === "companyname")) return i;
  }
  return 0;
}

function colFinder(header) {
  const H = header.map(norm);
  return (...cands) => {
    for (const c of cands) { const i = H.indexOf(norm(c)); if (i >= 0) return i; }
    for (const c of cands) { const n = norm(c); const i = H.findIndex(h => h && (h.includes(n) || n.includes(h))); if (i >= 0) return i; }
    return -1;
  };
}

export function parseCsv(text) {
  text = String(text || "").replace(/^\uFEFF/, "");
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else if (c !== "\r") cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(v => String(v).trim()));
}

function sheetToRows(XLSX, ws) {
  return XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false });
}

function classifySheet(header) {
  const H = header.map(norm);
  const has = (...c) => c.some(x => H.includes(norm(x)));
  if (has("classification", "category") && (has("one-liner", "oneliner", "summary") || has("website"))) return "roster";
  if (has("grade") && (has("traction") || has("notes") || H.some(h => h.includes("interview")))) return "interview";
  if (has("review status", "status") || has("solution description", "solution") || H.some(h => h.includes("targetmarket"))) return "application";
  return null;
}

export async function readSources(XLSX, files) {
  const out = [];
  for (const file of files) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (ext === "csv" || ext === "tsv" || ext === "txt") {
      const text = await file.text();
      out.push({ file: file.name, sheet: file.name, rows: parseCsv(text) });
    } else {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array", cellDates: true });
      for (const sn of wb.SheetNames) out.push({ file: file.name, sheet: sn, rows: sheetToRows(XLSX, wb.Sheets[sn]) });
    }
  }
  return out;
}

const splitMulti = (v) => clean(v).split(/[,/·;]|\n/).map(x => x.trim())
  .filter(x => x && x.length < 40 && !/^\(.*\)$/.test(x));

// Cloud credits a team can request. Kept as a plain list of well-known vendor
// names so a free-text answer ("we'd like AWS and some GPU credits") can be
// turned into tags without asking anyone to pick from a dropdown.
const CREDIT_PROVIDERS = ["AWS", "Azure", "GCP", "Cloudflare", "Vercel", "GitHub", "Datadog", "Snowflake", "Twilio", "Stripe"];
function pickCredits(v) {
  const raw = clean(v);
  if (!raw) return { list: [], note: "" };
  const low = raw.toLowerCase();
  const list = [];
  for (const p of CREDIT_PROVIDERS) {
    if (!low.includes(p.toLowerCase())) continue;
    if (list.some(x => x.toLowerCase().includes(p.toLowerCase()))) continue;
    list.push(p);
  }
  let rest = raw;
  list.forEach(p => { rest = rest.replace(new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " "); });
  rest = rest.replace(/[,/·;\n]+/g, " ").replace(/\s+/g, " ").trim();
  return { list, note: rest.length >= 12 ? raw : "" };
}

const labeled = (pairs) => pairs.filter(([, v]) => clean(v)).map(([k, v]) => `[${k}]\n${clean(v)}`).join("\n\n");

export function buildUploadedText(r) {
  return labeled([
    ["One-liner", r.oneliner],
    ["Target market and customer problem", r.problem],
    ["Solution", r.solution],
    ["Team background", r.history],
    ["Traction", r.traction],
    ["Differentiation, plan and recent changes", r.detail],
    ["Hardest technical problem solved", r.techHighlight],
    ["How they use AI", r.aiOptimization],
    ["What they want from the programme", r.programExpectation],
    ["Interview summary", r.interviewSummary],
    ["Interview notes", r.interviewNotable],
  ]);
}

export function hydrateFinalist(r) {
  return {
    ...r,
    target: r.target || r.problem || "",
    uploadedText: r.uploadedText || buildUploadedText(r),
  };
}

export function extractFinalists(XLSX, sources) {
  let roster = null, interview = null, application = null;
  const seenSheets = [];

  for (const src of sources) {
    if (!src.rows || !src.rows.length) continue;
    const hi = findHeaderRow(src.rows);
    const header = (src.rows[hi] || []).map(clean);
    const kind = classifySheet(header);
    seenSheets.push({ file: src.file, sheet: src.sheet, kind: kind || "(not recognised)", rows: src.rows.length - hi - 1 });
    const parsed = { header, body: src.rows.slice(hi + 1) };
    if (kind === "roster" && !roster) roster = parsed;
    if (kind === "interview" && !interview) interview = parsed;
    if (kind === "application" && !application) application = parsed;
  }

  if (!roster && !application) {
    return { finalists: [], stats: { seenSheets }, problems: [
      "No roster and no application file were recognised. A roster needs a 'Classification' column plus a one-liner or website; an application file needs 'Status' or 'Solution'.",
    ] };
  }

  const iv = { byEmail: new Map(), byName: new Map() };
  if (interview) {
    const f = colFinder(interview.header);
    const c = {
      grade: f("Grade"), name: f("Team", "Company"), email: f("Email"),
      incorp: f("Incorporated"), founded: f("Incorporation date"), sector: f("Sector", "Industry"),
      oneline: f("One-liner"), summary: f("Interview summary"), traction: f("Traction"),
      notable: f("Notes"), sideJob: f("Other commitments"), hours: f("Hours per week", "Hours"),
    };
    for (const r of interview.body) {
      if (!r || !r.some(v => clean(v))) continue;
      const rec = {
        grade: clean(r[c.grade]), sector: clean(r[c.sector]), oneline: clean(r[c.oneline]),
        summary: clean(r[c.summary]), traction: clean(r[c.traction]), notable: clean(r[c.notable]),
        sideJob: clean(r[c.sideJob]), hours: clean(r[c.hours]),
        incorp: clean(r[c.incorp]), founded: excelDate(r[c.founded]),
      };
      const em = norm(r[c.email]), nm = norm(r[c.name]);
      if (em && !iv.byEmail.has(em)) iv.byEmail.set(em, rec);
      if (nm && !iv.byName.has(nm)) iv.byName.set(nm, rec);
    }
  }

  const ap = { byEmail: new Map(), byName: new Map(), finalistEmails: new Set() };
  if (application) {
    const f = colFinder(application.header);
    const c = {
      status: f("Status", "Review status"), submitted: f("Submitted"), ceo: f("Founder", "Founder name"),
      email: f("Email"), name: f("Company", "Company name"),
      incorp: f("Incorporated"), founded: f("Incorporation date"), sector: f("Sector"),
      oneliner: f("One-liner"), site: f("Website"),
      links: f("Links"), deck: f("IR deck"),
      solo: f("Solo founder"), team: f("Team members"),
      problem: f("Target market and customer problem", "Problem"), solution: f("Solution description", "Solution"),
      demand: f("Demand evidence"), diff: f("Differentiation"),
      history: f("Team background"), plan: f("Next 90 days plan"),
      results: f("Key results"), revise: f("Recent changes from feedback"),
      sideJob: f("Other commitments"), hours: f("Hours per week"),
      tech: f("Hardest technical problem solved"), aiOpt: f("How they use AI"),
      expect: f("What they want from the programme"), credits: f("Perks wanted"), channel: f("How they heard about us"),
    };
    for (const r of application.body) {
      if (!r || !r.some(v => clean(v))) continue;
      const g = (k) => clean(r[c[k]]);
      const rec = {
        status: g("status"), submitted: g("submitted"), ceo: g("ceo"), company: g("name"),
        incorp: g("incorp"), founded: excelDate(r[c.founded]), sector: g("sector"),
        oneliner: g("oneliner"), site: g("site"), links: g("links"), deck: g("deck"),
        solo: g("solo"), team: g("team"),
        problem: g("problem"), solution: g("solution"), demand: g("demand"), diff: g("diff"),
        history: g("history"), plan: g("plan"), results: g("results"), revise: g("revise"),
        sideJob: g("sideJob"), hours: g("hours"), tech: g("tech"), aiOpt: g("aiOpt"),
        expect: g("expect"), credits: g("credits"), channel: g("channel"),
      };
      const em = norm(r[c.email]), nm = norm(rec.company);
      if (em && !ap.byEmail.has(em)) ap.byEmail.set(em, { ...rec, email: clean(r[c.email]) });
      if (nm && !ap.byName.has(nm)) ap.byName.set(nm, { ...rec, email: clean(r[c.email]) });
      if (em && /finalist/i.test(rec.status)) ap.finalistEmails.add(em);
    }
  }

  const entries = [];
  const seenEmail = new Set();
  const extraInApplication = [];
  if (roster) {
    const f = colFinder(roster.header);
    const c = { cls: f("Classification", "Category"), name: f("Team", "Company"), ceo: f("Founder"),
      email: f("Email"), oneliner: f("One-liner"), site: f("Website") };
    for (const r of roster.body) {
      if (!r || !r.some(v => clean(v))) continue;
      const company = clean(r[c.name]);
      if (!company) continue;
      const email = clean(r[c.email]);
      if (email) seenEmail.add(norm(email));
      entries.push({
        source: "roster", company, email, ceo: clean(r[c.ceo]),
        oneliner: clean(r[c.oneliner]), site: clean(r[c.site]),
        productType: clean(r[c.cls]).split("/").map(x => x.trim()).filter(x => x && !/^\(.*\)$/.test(x)),
      });
    }
  }
  if (roster) {
    for (const em of ap.finalistEmails) {
      if (seenEmail.has(em)) continue;
      const a = ap.byEmail.get(em);
      if (!a) continue;
      extraInApplication.push(`${a.company || "(unnamed)"} (${a.email}) — marked finalist on the application but absent from the roster, so excluded`);
    }
  } else {
    for (const em of ap.finalistEmails) {
      const a = ap.byEmail.get(em);
      if (!a) continue;
      entries.push({ source: "application", company: a.company, email: a.email, ceo: a.ceo,
        oneliner: a.oneliner, site: a.site, productType: [] });
    }
  }

  const finalists = [], problems = [], usedIds = new Set();
  let withApp = 0, withInterview = 0;

  for (const e of entries) {
    const em = norm(e.email), nm = norm(e.company);
    const A = (em && ap.byEmail.get(em)) || ap.byName.get(nm) || null;
    const B = (em && iv.byEmail.get(em)) || iv.byName.get(nm) || null;
    if (A) withApp++;
    if (B) withInterview++;
    if (!A) problems.push(`No application row: ${e.company}${e.email ? ` (${e.email})` : ""}`);
    if (!B) problems.push(`No interview row: ${e.company}${e.email ? ` (${e.email})` : ""}`);

    const oneliner = e.oneliner || (A && A.oneliner) || (B && B.oneline) || "";

    const problem = (A && A.problem) || "";
    const solution = (A && A.solution) || oneliner || "";
    const target = (A && A.problem) || "";
    const history = A ? labeled([["Team background", A.history], ["Founding team", A.solo], ["Team members", A.team]]) : "";
    const traction = A ? labeled([["Key results", A.results], ["Demand evidence", A.demand]])
                       : (B ? B.traction : "");
    const detail = A ? labeled([["Differentiation", A.diff], ["Next 90 days plan", A.plan],
                                ["Recent changes from feedback", A.revise]]) : "";

    const uploadedText = labeled([
      ["One-liner", oneliner],
      ["Target market and customer problem", A && A.problem],
      ["Solution", A && A.solution],
      ["Demand evidence", A && A.demand],
      ["Differentiation", A && A.diff],
      ["Team background", A && A.history],
      ["Team members", A && A.team],
      ["Next 90 days plan", A && A.plan],
      ["Key results", A && A.results],
      ["Recent changes from feedback", A && A.revise],
      ["Hardest technical problem solved", A && A.tech],
      ["How they use AI", A && A.aiOpt],
      ["What they want from the programme", A && A.expect],
      ["Interview summary", B && B.summary],
      ["Interview notes", B && B.notable],
      ["Traction reported at interview", B && B.traction],
    ]);

    const sectorSrc = (A && A.sector) || (B && B.sector) || "";
    let base = "fin-" + (norm(e.company).replace(/[^a-z0-9]/g, "").slice(0, 24) || "team");
    let id = base, n = 2;
    while (usedIds.has(id)) id = `${base}-${n++}`;
    usedIds.add(id);

    finalists.push({
      id, company: e.company, ceo: e.ceo || (A && A.ceo) || "", email: e.email || (A && A.email) || "", phone: "",
      website: e.site || (A && A.site) || "",
      oneliner, problem, solution, target, history,
      sector: splitMulti(sectorSrc),
      productType: e.productType,
      traction, detail, uploadedText,
      irDeckUrl: (A && A.deck) || "",
      portfolioLinks: (A && A.links) || "",
      creditsWanted: A ? pickCredits(A.credits).list : [],
      creditsNote: A ? pickCredits(A.credits).note : "",
      helpWanted: [], helpVerified: false,
      programExpectation: (A && A.expect) || "",
      techHighlight: (A && A.tech) || "",
      aiOptimization: (A && A.aiOpt) || "",
      teamInfo: (A && A.team) || "",
      soloFounder: (A && A.solo) || "",
      interviewGrade: (B && B.grade) || "",
      interviewSummary: (B && B.summary) || "",
      interviewNotable: (B && B.notable) || "",
      foundedDate: (A && A.founded) || (B && B.founded) || "",
      incorporated: (A && A.incorp) || (B && B.incorp) || "",
      sideJob: (A && A.sideJob) || (B && B.sideJob) || "",
      weeklyHours: (A && A.hours) || (B && B.hours) || "",
      submittedAt: (A && A.submitted) || "",
      reviewStatus: (A && A.status) || "",
      sourceOf: [...new Set([e.source, A ? "application" : null, B ? "interview" : null].filter(Boolean))].join("+"),
      industryTax: null, vertical: [],
      custom: false, imported: false, demo: false, fromFinalistSheet: true,
    });
  }

  return {
    finalists,
    excludedFromApplication: extraInApplication,
    stats: {
      seenSheets, total: finalists.length,
      excluded: extraInApplication.length,
      withApp, withInterview,
      matched: withApp || withInterview,
      hasInterviewSheet: !!interview, hasApplication: !!application, hasRoster: !!roster,
      avgTextLen: finalists.length ? Math.round(finalists.reduce((n, f) => n + f.uploadedText.length, 0) / finalists.length) : 0,
    },
    problems,
  };
}

export function buildFinalistPlan(finalists, existing) {
  const key = (a) => String(a.email || "").trim().toLowerCase()
    || "co:" + String(a.company || "").replace(/\s+/g, "").toLowerCase();
  const cur = new Map((existing || []).map(a => [key(a), a]));
  const incoming = (finalists || []).map(f => ({ f, prev: cur.get(key(f)) || null }));
  const inKeys = new Set((finalists || []).map(key));
  const missing = (existing || []).filter(a => !inKeys.has(key(a)));
  return {
    incoming,
    newN: incoming.filter(x => !x.prev).length,
    updN: incoming.filter(x => x.prev).length,
    missing,
  };
}
