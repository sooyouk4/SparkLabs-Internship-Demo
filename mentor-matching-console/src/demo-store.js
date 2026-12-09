// ============================================================================
//  demo-store.js — the persistence layer for the public demo.
//
//  This replaces the original hosted-database client. It exposes exactly the same
//  functions the console already called, so the application code did not have
//  to be rewritten around a different data model; only the import changed.
//
//  Everything lives in memory, seeded from src/demo-data.js and mirrored into
//  localStorage so a reload keeps your edits. There is no network client here,
//  no API key, no environment variable, and no login: `getSession()` returns a
//  fixed demo reviewer so the console opens straight onto the product.
//
//  "Reset demo data" in the admin screen clears the localStorage mirror and
//  re-seeds, which is the intended way out of any state you get yourself into.
// ============================================================================

import { ALUMNI as DEMO_ALUMNI, COHORTS as DEMO_COHORTS, DIVISIONS } from "./demo-data.js";
import { worstCaseData } from "./demo-data-worst.js";

// Dev-only dataset switch for stress-testing layouts: ?data=worst|empty|one|huge.
// Each dataset keeps its own storage namespace so the normal demo is untouched.
// Production builds ignore the parameter.
const DATASET = (() => {
  if (!import.meta.env.DEV || typeof location === "undefined") return "";
  return new URLSearchParams(location.search).get("data") || "";
})();
const FIXTURE = DATASET ? worstCaseData(DATASET) : null;
export const ACTIVE_DATASET = FIXTURE ? DATASET : "";
const ALUMNI = FIXTURE ? FIXTURE.alumni : DEMO_ALUMNI;
const COHORTS = FIXTURE ? FIXTURE.cohorts : DEMO_COHORTS;
const keepRequest = FIXTURE ? FIXTURE.keepRequest : () => true;

const NS = FIXTURE ? `mmc_demo_${DATASET}:` : "mmc_demo:";
const nowISO = () => new Date().toISOString();
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();
const daysAhead = (n) => new Date(Date.now() + n * 86400000).toISOString();

/** Local slot string "YYYY-MM-DD HH:mm" n days from today. */
function slotIn(n, hhmm) {
  const d = new Date(Date.now() + n * 86400000);
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${hhmm}`;
}

/* ============================ storage primitives ============================ */

function read(table, seed) {
  try {
    const raw = localStorage.getItem(NS + table);
    if (raw != null) return JSON.parse(raw);
  } catch {
    /* corrupted or unavailable storage falls through to the seed */
  }
  const value = typeof seed === "function" ? seed() : seed;
  write(table, value);
  return value;
}

function write(table, value) {
  try {
    localStorage.setItem(NS + table, JSON.stringify(value));
  } catch {
    // Quota is reachable if someone pastes a very large application document.
    // Losing the mirror is survivable — the in-memory copy still works for the
    // rest of the session — so this is deliberately not surfaced as an error.
  }
  return value;
}

/**
 * The stored rows as they are right now. The store is synchronous
 * localStorage behind an async API, so the first render can start from exactly
 * what the async fetches will return a moment later, and nothing on screen
 * moves when they land.
 */
export function readInitialState() {
  return {
    requests: read("requests", seedRequests),
    matches: read("matches", seedMatches),
    cohorts: read("cohort_state", () => COHORTS),
    alumni: read("alumni_state", () => ALUMNI),
  };
}

/** Wipe the mirror. The next read re-seeds from demo-data.js. */
export function resetDemoData() {
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(NS)) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* nothing to clear */
  }
}

/** Signals to the console that a persistence layer is present. */
export const storageReady = true;


/* ============================ auth (removed) ============================ */

//  The original gated the console behind Google OAuth plus a staff allowlist.
//  The demo has no accounts and no gate: this session is always a signed-in
//  reviewer so every screen is reachable immediately.

export const DEMO_USER = {
  email: "reviewer@example.test",
  name: "Demo Reviewer",
  role: "staff",
};

const DEMO_SESSION = { user: { email: DEMO_USER.email, id: "demo-user" } };

export async function getSession() {
  return DEMO_SESSION;
}

export function onAuthChange(cb) {
  // Fire once so any subscriber sees the session, then never change.
  Promise.resolve().then(() => cb(DEMO_SESSION, "SIGNED_IN"));
  return () => {};
}

export async function signInWithGoogle() {
  return { error: null };
}

export async function signOut() {
  /* no-op: there is nothing to sign out of */
}

export async function fetchMyMembership(email) {
  if (!email) return null;
  return { ...DEMO_USER, email: String(email).toLowerCase().trim() };
}

export async function fetchAllMembers() {
  return [DEMO_USER];
}

/* ============================ seeds ============================ */

const alumById = Object.fromEntries(ALUMNI.map((a) => [a.id, a]));
const menteeOf = (id) => COHORTS.flatMap((c) => c.applicants).find((a) => a.id === id);

function seedRequests() {
  return seedRequestRows().filter((r) => keepRequest(r));
}
function seedRequestRows() {
  const mk = (r) => {
    const mentor = alumById[r.mentorId] || {};
    const mentee = menteeOf(r.menteeId) || {};
    return {
      id: r.id,
      menteeId: r.menteeId,
      menteeCompany: mentee.company || "",
      menteeEmail: mentee.email || "",
      mentorId: r.mentorId,
      mentorCompany: mentor.company || "",
      mentorEmail: mentor.email || "",
      mentorCeo: mentor.ceo || null,
      menteeOneliner: mentee.oneliner || null,
      menteeAttendee: r.menteeAttendee || null,
      status: r.status,
      proposedSlots: r.proposedSlots || [],
      proposedBy: r.proposedBy || null,
      blockedSlots: [],
      finalSlot: r.finalSlot || null,
      prevSlot: null,
      durationMin: 60,
      meetLink: r.meetLink || null,
      picEmails: [DEMO_USER.email],
      picNames: [DEMO_USER.name],
      mentorToken: r.id + "-mentor",
      menteeToken: r.id + "-mentee",
      createdTs: daysAgo(r.age ?? 5),
      updatedTs: daysAgo(Math.max(0, (r.age ?? 5) - 2)),
    };
  };

  return [
    mk({ id: "req-1001", menteeId: "a26-kestrel", mentorId: "northgate-signal", status: "Requested", age: 3 }),
    mk({
      id: "req-1002",
      menteeId: "a26-kestrel",
      mentorId: "quillbank-studio",
      status: "Times proposed",
      proposedBy: "Mentor",
      proposedSlots: [
        { date: slotIn(4, "00:00").slice(0, 10), start: "10:00", end: "12:00" },
        { date: slotIn(6, "00:00").slice(0, 10), start: "14:00", end: "16:00" },
      ],
      age: 6,
    }),
    mk({
      id: "req-1003",
      menteeId: "a26-thornfield",
      mentorId: "meridian-chart",
      status: "Scheduled",
      finalSlot: slotIn(3, "11:00"),
      meetLink: "https://meet.example.test/demo-thornfield-meridian",
      age: 9,
    }),
    mk({
      id: "req-1004",
      menteeId: "a26-halston",
      mentorId: "tessera-pay",
      status: "Completed",
      finalSlot: slotIn(-6, "15:00"),
      meetLink: "https://meet.example.test/demo-halston-tessera",
      age: 20,
    }),
    mk({
      id: "req-1005",
      menteeId: "a26-brightpath",
      mentorId: "lanterna-learning",
      status: "Stuck",
      proposedBy: "Mentee",
      proposedSlots: [{ date: slotIn(2, "00:00").slice(0, 10), start: "09:00", end: "10:00" }],
      age: 14,
    }),
    mk({ id: "req-1006", menteeId: "a26-orchard", mentorId: "aurel-skin", status: "Requested", age: 1 }),
    mk({
      id: "req-1007",
      menteeId: "a26-ironvale",
      mentorId: "ferrous-line",
      status: "Scheduled",
      finalSlot: slotIn(8, "16:00"),
      meetLink: "https://meet.example.test/demo-ironvale-ferrous",
      age: 11,
    }),
    mk({
      id: "req-1008",
      menteeId: "a26-solstice",
      mentorId: "kelp-carbon",
      status: "Cancelled",
      age: 25,
    }),
  ];
}

function seedMatches() {
  const kept = new Set(read("requests", seedRequests).map((r) => r.id));
  return seedMatchRows()
    .filter((m) => kept.has(m.requestId))
    .map((m) => ({
      ...m,
      applicantCompany: menteeOf(m.applicantId)?.company ?? m.applicantCompany,
      alumCompany: alumById[m.alumId]?.company ?? m.alumCompany,
    }));
}
function seedMatchRows() {
  return [
    {
      applicantId: "a26-halston",
      applicantCompany: "Halston Rail",
      alumId: "tessera-pay",
      alumCompany: "Tessera Pay",
      ts: daysAgo(6),
      requestId: "req-1004",
    },
    {
      applicantId: "a26-thornfield",
      applicantCompany: "Thornfield Clinic Systems",
      alumId: "meridian-chart",
      alumCompany: "Meridian Chart",
      ts: daysAhead(3),
      requestId: "req-1003",
    },
    {
      applicantId: "a26-ironvale",
      applicantCompany: "Ironvale Systems",
      alumId: "ferrous-line",
      alumCompany: "Ferrous Line",
      ts: daysAhead(8),
      requestId: "req-1007",
    },
  ];
}

function seedNotes() {
  return {
    "a26-halston::tessera-pay": [
      {
        ts: daysAgo(6),
        text:
          "Covered licensing sequence for the two target jurisdictions. Tessera's advice: file the smaller market first, use the approval as evidence for the larger one, and budget nine months rather than four.\n\nAction items: draft the compliance narrative for the data room; introduce Halston to Tessera's former regulatory counsel.",
        source: "manual",
        requestId: "req-1004",
      },
    ],
  };
}

function seedOutbox() {
  const mail = (id, requestId, to, toRole, kind, subject, ts, sendOk = true, sendError = null) => ({
    id,
    requestId,
    to,
    toRole,
    kind,
    subject,
    body: `<p>Demo message. No email is sent from this build — the outbox is local.</p>`,
    ts,
    sendOk,
    sendError,
  });
  return [
    mail("m-1", "req-1001", "priya@northgate-signal.example.test", "Mentor", "request", "Meeting request from Kestrel Studio", daysAgo(3)),
    mail("m-2", "req-1001", DEMO_USER.email, "PIC", "requested", "Request sent to Northgate Signal", daysAgo(3)),
    mail("m-3", "req-1002", "tomas@quillbank.example.test", "Mentor", "request", "Meeting request from Kestrel Studio", daysAgo(6)),
    mail("m-4", "req-1002", DEMO_USER.email, "PIC", "notify", "Quillbank Studio proposed times", daysAgo(4)),
    mail("m-5", "req-1002", "noor@kestrelstudio.example.test", "Mentee", "finalize", "Please confirm one of the proposed times", daysAgo(4)),
    mail("m-6", "req-1003", "priti@thornfield.example.test", "Mentee", "confirmed", "Meeting confirmed with Meridian Chart", daysAgo(7)),
    mail("m-7", "req-1003", "hana@meridianchart.example.test", "Mentor", "confirmed", "Meeting confirmed with Thornfield Clinic Systems", daysAgo(7)),
    mail("m-8", "req-1005", "mira@lanterna.example.test", "Mentor", "stuck", "Scheduling needs a hand", daysAgo(9)),
    mail("m-9", "req-1005", DEMO_USER.email, "PIC", "stuck", "Brightpath / Lanterna coordination stuck", daysAgo(9)),
    mail("m-10", "req-1008", "aisha@solsticegrid.example.test", "Mentee", "cancelled", "Meeting request cancelled", daysAgo(20)),
    mail("m-11", "req-1006", "bianca@aurelskin.example.test", "Mentor", "request", "Meeting request from Orchard & Oak", daysAgo(1)),
    mail(
      "m-12",
      "req-1001",
      "priya@northgate-signal.example.test",
      "Mentor",
      "remind",
      "Reminder: Kestrel Studio is waiting on your availability",
      daysAgo(1),
      false,
      "Simulated delivery failure (demo)"
    ),
  ];
}

function seedActivity() {
  const act = (action, detail, ts) => ({
    user_email: DEMO_USER.email,
    user_name: DEMO_USER.name,
    action,
    detail,
    created_at: ts,
  });
  return [
    act("login", null, daysAgo(0)),
    act("match", "Kestrel Studio → ranked candidates", daysAgo(0)),
    act("request", "Kestrel Studio → Northgate Signal", daysAgo(3)),
    act("search", "denial prevention", daysAgo(3)),
    act("match", "Thornfield Clinic Systems → ranked candidates", daysAgo(9)),
    act("request", "Thornfield Clinic Systems → Meridian Chart", daysAgo(9)),
    act("login", null, daysAgo(9)),
    act("request", "Halston Rail → Tessera Pay", daysAgo(20)),
  ];
}

/* ============================ requests ============================ */

export async function fetchRequests() {
  return read("requests", seedRequests);
}

export async function insertRequest(req) {
  const rows = read("requests", seedRequests);
  const id = "req-" + (1000 + rows.length + 1) + "-" + rows.length;
  const row = {
    ...req,
    id,
    status: "Requested",
    proposedSlots: [],
    blockedSlots: [],
    finalSlot: null,
    durationMin: 60,
    mentorToken: id + "-mentor",
    menteeToken: id + "-mentee",
    createdTs: nowISO(),
    updatedTs: nowISO(),
  };
  write("requests", [...rows, row]);
  return row;
}

export async function updateRequest(id, patch) {
  const rows = read("requests", seedRequests);
  write(
    "requests",
    rows.map((r) => (r.id === id ? { ...r, ...patch, updatedTs: nowISO() } : r))
  );
}

export async function fetchRequestByToken(token) {
  const rows = read("requests", seedRequests);
  const asMentor = rows.find((r) => r.mentorToken === token);
  if (asMentor) return { role: "Mentor", req: asMentor };
  const asMentee = rows.find((r) => r.menteeToken === token);
  if (asMentee) return { role: "Mentee", req: asMentee };
  return null;
}

/* ============================ matches ============================ */

export async function fetchMatches() {
  return read("matches", seedMatches);
}

export async function insertMatch(m) {
  write("matches", [...read("matches", seedMatches), m]);
}

export async function deleteMatch(requestId) {
  write(
    "matches",
    read("matches", seedMatches).filter((m) => m.requestId !== requestId)
  );
}

/* ============================ meeting notes ============================ */

export async function fetchNotes() {
  return read("notes", seedNotes);
}

export async function insertNote(menteeId, mentorId, text, audioUrl) {
  const all = read("notes", seedNotes);
  const k = menteeId + "::" + mentorId;
  const next = { ...all, [k]: [...(all[k] || []), { ts: nowISO(), text: text || "", audio: audioUrl || undefined, source: "manual" }] };
  write("notes", next);
}

/* ============================ outbox ============================ */

export async function fetchOutbox(limit = 300) {
  return read("outbox", seedOutbox)
    .slice()
    .sort((a, b) => new Date(b.ts) - new Date(a.ts))
    .slice(0, limit);
}

export async function insertOutbox(mail) {
  const rows = read("outbox", seedOutbox);
  write("outbox", [
    ...rows,
    {
      id: "m-" + (rows.length + 1) + "-" + Date.now().toString(36),
      requestId: mail.requestId || null,
      to: mail.to,
      toRole: mail.toRole,
      kind: mail.kind,
      subject: mail.subject || "",
      body: mail.body || "",
      ts: nowISO(),
      sendOk: mail.sendOk !== false,
      sendError: mail.sendOk === false ? mail.sendError || "Unknown error" : null,
    },
  ]);
}

/* ============================ cached derived state ============================ */
//  These caches exist so an expensive computation is done once and reused. In
//  the demo the computation is cheap and local, but keeping the caches means
//  the console's loading and "already computed" states still behave as built.

export async function fetchAiCache() {
  return read("aicache", {});
}
export async function saveAiCacheEntry(key, value) {
  write("aicache", { ...read("aicache", {}), [key]: value });
}

export async function fetchWhyCache() {
  return read("whycache", {});
}
export async function saveWhyCache(key, value) {
  write("whycache", { ...read("whycache", {}), [key]: value });
}

export async function fetchSortedCache() {
  return read("sortedcache", {});
}
export async function saveSortedCache(id, v) {
  write("sortedcache", { ...read("sortedcache", {}), [id]: v });
}

export async function fetchSummaries() {
  const rows = read("summaries", {});
  const p = {}, s = {}, t = {}, h = {};
  Object.entries(rows).forEach(([id, r]) => {
    p[id] = r.problem || "";
    s[id] = r.solution || "";
    t[id] = r.target || "";
    h[id] = r.headline || "";
  });
  return { p, s, t, h };
}
export async function saveSummary(applicantId, v) {
  write("summaries", { ...read("summaries", {}), [applicantId]: v });
}

export async function fetchEmbeddings() {
  return read("embeddings", {});
}
export async function saveEmbedding(id, kind, vectors, hashes) {
  const all = read("embeddings", {});
  const entry = { ...(all[id] || {}) };
  Object.entries(vectors).forEach(([f, v]) => {
    if (v) {
      entry[f] = v;
      entry[f + "Hash"] = hashes[f] || null;
    }
  });
  write("embeddings", { ...all, [id]: entry });
}

export async function fetchAlumOverrides() {
  return read("alum_overrides", {});
}
export async function saveAlumOverride(id, patch) {
  write("alum_overrides", { ...read("alum_overrides", {}), [id]: patch });
}

export async function fetchMeetingNoteCache() {
  return read("meeting_note_cache", {});
}
export async function saveMeetingNoteCache(id, value) {
  write("meeting_note_cache", { ...read("meeting_note_cache", {}), [id]: value });
}

/* ============================ directory & cohort state ============================ */

export async function fetchAlumniState() {
  return read("alumni_state", () => ALUMNI);
}
export async function saveAlumniState(alumni) {
  write("alumni_state", alumni);
}

export async function fetchCohortState() {
  return read("cohort_state", () => COHORTS);
}

export async function saveCohortState(cohorts) {
  // Keep one restore point, mirroring the original's backup-before-overwrite
  // behaviour so the admin screen's restore flow has something real to restore.
  const prev = read("cohort_state", () => COHORTS);
  const backups = read("cohort_backups", []);
  write("cohort_backups", [{ id: "bk-" + Date.now().toString(36), reason: "auto-save", created_at: nowISO(), data: prev }, ...backups].slice(0, 3));
  write("cohort_state", cohorts);
}

export async function fetchCohortBackups(limit = 20) {
  return read("cohort_backups", [])
    .slice(0, limit)
    .map((r) => ({
      id: r.id,
      reason: r.reason,
      created_at: r.created_at,
      cohortCount: Array.isArray(r.data) ? r.data.length : 0,
      applicantCount: Array.isArray(r.data) ? r.data.reduce((n, c) => n + (c.applicants?.length || 0), 0) : 0,
    }));
}

export async function restoreCohortBackup(backupId) {
  const backups = read("cohort_backups", []);
  const row = backups.find((b) => b.id === backupId);
  if (!row) throw new Error("Backup not found");
  const current = read("cohort_state", () => COHORTS);
  write("cohort_backups", [{ id: "bk-" + Date.now().toString(36), reason: "before-restore", created_at: nowISO(), data: current }, ...backups].slice(0, 3));
  write("cohort_state", row.data);
}

/* ============================ mail templates ============================ */

export async function fetchMailTemplates() {
  return read("mail_templates", {});
}
export async function saveMailTemplate(key, subject, body, updatedBy) {
  write("mail_templates", {
    ...read("mail_templates", {}),
    [key]: { subject, body, updatedBy: updatedBy || DEMO_USER.name, updatedAt: nowISO() },
  });
  return true;
}
export async function resetMailTemplate(key) {
  const all = { ...read("mail_templates", {}) };
  delete all[key];
  write("mail_templates", all);
  return true;
}

/* ============================ activity log ============================ */

export async function logActivity(email, name, action, detail) {
  if (!email) return;
  const rows = read("activity", seedActivity);
  write(
    "activity",
    [
      {
        user_email: String(email).toLowerCase().trim(),
        user_name: name || DEMO_USER.name,
        action,
        detail: detail ? String(detail).slice(0, 300) : null,
        created_at: nowISO(),
      },
      ...rows,
    ].slice(0, 500)
  );
}

export async function fetchActivityLog(limit = 3000) {
  return read("activity", seedActivity)
    .slice()
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, limit);
}

/* ============================ uploads ============================ */
//  The original wrote the original CSV/XLSX to object storage. The demo keeps
//  only the metadata, so the "recent uploads" list still populates and nothing
//  a visitor uploads leaves their browser.

export async function uploadOriginalFile(file, meta) {
  const rows = read("uploads", []);
  const path = `${meta.cohortId || "misc"}/${Date.now()}_${String(file?.name || "upload").replace(/[^\w.-]/g, "_")}`;
  write("uploads", [
    {
      id: "up-" + rows.length,
      division: meta.division || null,
      project: meta.project || null,
      cohort_id: meta.cohortId || null,
      filename: file?.name || "upload",
      storage_path: path,
      file_size: file?.size || 0,
      uploaded_by: meta.uploadedBy || DEMO_USER.email,
      uploaded_by_name: meta.uploadedByName || DEMO_USER.name,
      parsed_count: meta.parsedCount ?? null,
      created_at: nowISO(),
    },
    ...rows,
  ]);
  return path;
}

export async function fetchFileUploads(cohortId) {
  const rows = read("uploads", []);
  return cohortId ? rows.filter((r) => r.cohort_id === cohortId) : rows;
}

export async function getFileDownloadUrl() {
  // Uploaded files are never stored in the demo, so there is nothing to link to.
  return null;
}

/* ============================ misc ============================ */

//  The original reconciled console company names against an internal fund
//  tracker. The demo has no external system, so the alias table is empty and
//  every lookup falls through to the company's own name.
export async function fetchNameAlias() {
  return {};
}
export async function saveNameAliasManual() {
  return true;
}

export { DIVISIONS };
