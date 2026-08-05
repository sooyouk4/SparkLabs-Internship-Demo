// Synthetic fixtures for the public demo.
//
// Every record here is invented. Names, emails, amounts, dates, ownership and
// notes are fictional and reserved-domain only (`example.test`). Dates are
// generated relative to the current date so that month-over-month deltas,
// forecasts and anomaly detection always have something meaningful to show.

import type { Row } from "@/lib/demo-data/schema";
import { CLAUDE_CODE_ANALYTICS_PROVIDER, CLAUDE_UPLOAD_PROVIDER } from "@/lib/claude-usage-constants";

// Deterministic pseudo-random generator so the demo looks identical on every
// render within a process, and identical across restarts on the same day.
function makeRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const now = new Date();
const YEAR = now.getUTCFullYear();
const MONTH = now.getUTCMonth();
const TODAY = now.getUTCDate();

function iso(y: number, m: number, d: number, h = 9, min = 0): string {
  return new Date(Date.UTC(y, m, d, h, min)).toISOString();
}
function dateOnly(y: number, m: number, d: number): string {
  return iso(y, m, d).slice(0, 10);
}
function monthKey(offset: number): string {
  const d = new Date(Date.UTC(YEAR, MONTH - offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
// A day-of-month that never lands in the future when the month is the current
// one — fixtures are generated relative to today, so an unclamped random day
// would produce records dated after "now".
function safeDay(monthsAgo: number, day: number): number {
  return monthsAgo === 0 ? Math.min(day, TODAY) : day;
}

// Days elapsed, and the length of the current month. Cumulative rows are
// spread across the whole month so month-to-date figures stay proportionate.
const ELAPSED = Math.max(1, TODAY);
const DAYS_IN_MONTH = new Date(Date.UTC(YEAR, MONTH + 1, 0)).getUTCDate();

// ---------------------------------------------------------------- divisions

const TEAMS = [
  { id: "team-platform", name: "Platform Engineering" },
  { id: "team-product", name: "Product Design" },
  { id: "team-growth", name: "Growth Marketing" },
  { id: "team-data", name: "Data Science" },
  { id: "team-ops", name: "Operations" },
  { id: "team-success", name: "Customer Success" },
];

const PEOPLE = [
  { name: "Alex Park", email: "alex.park@example.test", team: "team-platform", lead: true },
  { name: "Elena Rossi", email: "elena.rossi@example.test", team: "team-platform", lead: false },
  { name: "Marcus Hale", email: "marcus.hale@example.test", team: "team-platform", lead: false },
  { name: "Mina Lee", email: "mina.lee@example.test", team: "team-product", lead: true },
  { name: "Hana Kim", email: "hana.kim@example.test", team: "team-product", lead: false },
  { name: "Oliver Frank", email: "oliver.frank@example.test", team: "team-product", lead: false },
  { name: "Jordan Reyes", email: "jordan.reyes@example.test", team: "team-growth", lead: true },
  { name: "Sofia Marino", email: "sofia.marino@example.test", team: "team-growth", lead: false },
  { name: "Leo Dubois", email: "leo.dubois@example.test", team: "team-growth", lead: false },
  { name: "Priya Nair", email: "priya.nair@example.test", team: "team-data", lead: true },
  { name: "Tomas Vidal", email: "tomas.vidal@example.test", team: "team-data", lead: false },
  { name: "Yuki Tanaka", email: "yuki.tanaka@example.test", team: "team-data", lead: false },
  { name: "Sam Okafor", email: "sam.okafor@example.test", team: "team-ops", lead: true },
  { name: "Clara Mendes", email: "clara.mendes@example.test", team: "team-ops", lead: false },
  { name: "Noah Bergstrom", email: "noah.bergstrom@example.test", team: "team-success", lead: true },
  { name: "Ada Silva", email: "ada.silva@example.test", team: "team-success", lead: false },
  { name: "Ines Moreau", email: "ines.moreau@example.test", team: "team-success", lead: false },
];

const ADMIN_EMAIL = "admin@example.test";
const ADMIN_NAME = "Demo Administrator";

// ---------------------------------------------------------------- projects

type ProjectSeed = {
  id: string;
  name: string;
  team: string;
  owner: string;
  description: string;
  status: "approved" | "pending" | "rejected";
  savingsKrw: number | null;
  limit: number | null;
  wants: Array<"openrouter" | "anthropic" | "openai" | "gemini" | "resend">;
  impact?: string;
  monthsAgo: number;
};

const PROJECT_SEEDS: ProjectSeed[] = [
  { id: "proj-atlas", name: "Atlas Release Notes", team: "team-platform", owner: "alex.park@example.test", description: "Generates changelog drafts from merged pull requests and tags them by service.", status: "approved", savingsKrw: 3_200_000, limit: 220, wants: ["openrouter", "anthropic"], impact: "Cut release-note preparation from a half day to roughly twenty minutes per sprint.", monthsAgo: 11 },
  { id: "proj-sentinel", name: "Sentinel Log Triage", team: "team-platform", owner: "elena.rossi@example.test", description: "Summarises production incident logs and proposes a first-pass root cause.", status: "approved", savingsKrw: 5_400_000, limit: 400, wants: ["anthropic"], impact: "Median time to first hypothesis on a Sev-2 incident dropped from 40 to 12 minutes.", monthsAgo: 9 },
  { id: "proj-quarry", name: "Quarry Schema Assistant", team: "team-platform", owner: "marcus.hale@example.test", description: "Answers questions about internal database schemas and drafts migration files.", status: "approved", savingsKrw: 1_800_000, limit: 150, wants: ["openrouter"], monthsAgo: 6 },
  { id: "proj-loom", name: "Loom Design Critique", team: "team-product", owner: "mina.lee@example.test", description: "Reviews design exports against the internal accessibility checklist.", status: "approved", savingsKrw: 2_100_000, limit: 120, wants: ["anthropic", "openai"], impact: "Accessibility issues now caught before handoff rather than in QA.", monthsAgo: 8 },
  { id: "proj-palette", name: "Palette Copy Studio", team: "team-product", owner: "hana.kim@example.test", description: "Produces microcopy variants for in-product empty and error states.", status: "approved", savingsKrw: 900_000, limit: 80, wants: ["openai"], monthsAgo: 5 },
  { id: "proj-wayfinder", name: "Wayfinder Research Digest", team: "team-product", owner: "oliver.frank@example.test", description: "Clusters user-interview transcripts into recurring themes each week.", status: "pending", savingsKrw: 1_400_000, limit: 100, wants: ["anthropic", "gemini"], monthsAgo: 0 },
  { id: "proj-beacon", name: "Beacon Campaign Drafts", team: "team-growth", owner: "jordan.reyes@example.test", description: "Drafts lifecycle email sequences from a campaign brief and audience segment.", status: "approved", savingsKrw: 4_100_000, limit: 260, wants: ["openai", "openrouter", "resend"], impact: "Campaign drafting turnaround shortened from three days to one.", monthsAgo: 10 },
  { id: "proj-tidepool", name: "Tidepool SEO Auditor", team: "team-growth", owner: "sofia.marino@example.test", description: "Audits landing pages and returns a prioritised list of content gaps.", status: "approved", savingsKrw: 1_600_000, limit: 90, wants: ["gemini"], monthsAgo: 4 },
  { id: "proj-signal", name: "Signal Ad Variant Tester", team: "team-growth", owner: "leo.dubois@example.test", description: "Generates and scores ad creative variants before a paid campaign launch.", status: "pending", savingsKrw: 700_000, limit: 60, wants: ["openai"], monthsAgo: 0 },
  { id: "proj-meridian", name: "Meridian Feature Store Docs", team: "team-data", owner: "priya.nair@example.test", description: "Keeps feature-store documentation in sync with the deployed pipeline definitions.", status: "approved", savingsKrw: 2_800_000, limit: 300, wants: ["anthropic", "openrouter"], impact: "Documentation drift complaints from downstream teams stopped entirely.", monthsAgo: 12 },
  { id: "proj-cascade", name: "Cascade Anomaly Notes", team: "team-data", owner: "tomas.vidal@example.test", description: "Writes plain-language explanations for statistical anomalies flagged overnight.", status: "approved", savingsKrw: 3_600_000, limit: 340, wants: ["gemini", "anthropic"], monthsAgo: 7 },
  { id: "proj-lattice", name: "Lattice Notebook Reviewer", team: "team-data", owner: "yuki.tanaka@example.test", description: "Reviews analysis notebooks for unsupported claims before they are shared.", status: "approved", savingsKrw: 1_200_000, limit: 110, wants: ["openrouter"], monthsAgo: 3 },
  { id: "proj-ledger", name: "Ledger Invoice Reader", team: "team-ops", owner: "sam.okafor@example.test", description: "Extracts line items from vendor invoices and maps them to cost centres.", status: "approved", savingsKrw: 6_200_000, limit: 180, wants: ["openai", "gemini"], impact: "Monthly invoice reconciliation went from two full days to a single afternoon.", monthsAgo: 13 },
  { id: "proj-compass", name: "Compass Policy Answers", team: "team-ops", owner: "clara.mendes@example.test", description: "Answers internal policy questions from the current handbook revision only.", status: "approved", savingsKrw: 2_400_000, limit: 140, wants: ["anthropic"], monthsAgo: 6 },
  { id: "proj-harbor", name: "Harbor Vendor Screening", team: "team-ops", owner: "clara.mendes@example.test", description: "Summarises vendor security questionnaires into a one-page risk brief.", status: "rejected", savingsKrw: 500_000, limit: 400, wants: ["openai"], monthsAgo: 2 },
  { id: "proj-relay", name: "Relay Ticket Summaries", team: "team-success", owner: "noah.bergstrom@example.test", description: "Condenses long support threads into a handover summary for the next shift.", status: "approved", savingsKrw: 4_800_000, limit: 240, wants: ["anthropic", "openrouter"], impact: "Shift handovers no longer require re-reading the full ticket history.", monthsAgo: 9 },
  { id: "proj-anchor", name: "Anchor Knowledge Base", team: "team-success", owner: "ada.silva@example.test", description: "Turns resolved tickets into draft help-centre articles for editor review.", status: "approved", savingsKrw: 3_100_000, limit: 160, wants: ["openai", "anthropic"], monthsAgo: 5 },
  { id: "proj-drift", name: "Drift Sentiment Watch", team: "team-success", owner: "ines.moreau@example.test", description: "Tracks sentiment across support channels and flags accounts trending negative.", status: "approved", savingsKrw: 2_000_000, limit: 130, wants: ["gemini"], monthsAgo: 4 },
  { id: "proj-cobalt", name: "Cobalt Test Generator", team: "team-platform", owner: "alex.park@example.test", description: "Proposes unit tests for modules whose coverage has fallen below target.", status: "approved", savingsKrw: 2_600_000, limit: 200, wants: ["anthropic"], monthsAgo: 2 },
  { id: "proj-vellum", name: "Vellum Brand Voice Check", team: "team-product", owner: "mina.lee@example.test", description: "Checks outbound copy against the brand voice guide before publication.", status: "approved", savingsKrw: 800_000, limit: 70, wants: ["openrouter"], monthsAgo: 3 },
  { id: "proj-fathom", name: "Fathom Churn Explainer", team: "team-data", owner: "priya.nair@example.test", description: "Explains which behavioural signals moved a churn score during the last period.", status: "pending", savingsKrw: 3_400_000, limit: 280, wants: ["anthropic", "openai"], monthsAgo: 0 },
  { id: "proj-orchard", name: "Orchard Onboarding Coach", team: "team-success", owner: "noah.bergstrom@example.test", description: "Builds a tailored onboarding checklist from an account's product usage.", status: "approved", savingsKrw: 1_900_000, limit: 120, wants: ["openai"], monthsAgo: 1 },
  { id: "proj-pivot", name: "Pivot Budget Narratives", team: "team-ops", owner: "sam.okafor@example.test", description: "Drafts the written narrative that accompanies each monthly budget review.", status: "approved", savingsKrw: 1_500_000, limit: 90, wants: ["gemini"], monthsAgo: 1 },
  { id: "proj-summit", name: "Summit Roadmap Synthesis", team: "team-growth", owner: "jordan.reyes@example.test", description: "Merges competitive research into a single quarterly positioning brief.", status: "approved", savingsKrw: 2_200_000, limit: 150, wants: ["anthropic"], monthsAgo: 7 },
];

// ------------------------------------------------------------------- builder

export function buildSeedData(): Record<string, Row[]> {
  const rnd = makeRandom(20260805);
  const personByEmail = new Map(PEOPLE.map((p) => [p.email, p]));

  const teams: Row[] = TEAMS.map((t) => ({ ...t, blocked: false, reason_requested_at: null }));

  const projects: Row[] = PROJECT_SEEDS.map((p) => {
    const created = new Date(Date.UTC(YEAR, MONTH - p.monthsAgo, safeDay(p.monthsAgo, 3 + Math.floor(rnd() * 20))));
    const owner = personByEmail.get(p.owner);
    return {
      id: p.id,
      name: p.name,
      team_id: p.team,
      owner_name: owner?.name ?? ADMIN_NAME,
      owner_email: p.owner,
      description: p.description,
      approval_status: p.status,
      estimated_savings_krw: p.savingsKrw,
      impact_note: p.impact ?? null,
      requested_limit_usd: p.wants.includes("openrouter") ? p.limit : null,
      requested_anthropic_limit_usd: p.wants.includes("anthropic") ? p.limit : null,
      requested_openai_limit_usd: p.wants.includes("openai") ? p.limit : null,
      wants_openrouter: p.wants.includes("openrouter"),
      wants_anthropic: p.wants.includes("anthropic"),
      wants_openai: p.wants.includes("openai"),
      wants_gemini: p.wants.includes("gemini"),
      wants_resend: p.wants.includes("resend"),
      links:
        p.status === "approved" && rnd() > 0.5
          ? [
              { type: "github", url: `https://github.example.test/demo/${p.id}` },
              { type: "website", url: `https://${p.id}.example.test`, label: "Internal docs" },
            ]
          : [],
      created_by: p.owner,
      created_at: created.toISOString(),
      approved_by: p.status === "approved" ? ADMIN_EMAIL : null,
      approved_at: p.status === "approved" ? new Date(created.getTime() + 2 * 86400000).toISOString() : null,
    };
  });

  // --------------------------------------------------------------- API keys

  const apiKeys: Row[] = [];
  let keyCounter = 0;
  const maskedTail = () => String(4000 + Math.floor(rnd() * 5999));
  const masked = (prefix: string) => `${prefix}${"•".repeat(12)}${maskedTail()}`;

  function addKey(row: Row) {
    keyCounter += 1;
    apiKeys.push({ id: `key-${String(keyCounter).padStart(3, "0")}`, ...row });
  }

  // One shared OpenRouter proxy key per division, plus project-scoped keys.
  for (const team of TEAMS) {
    const created = new Date(Date.UTC(YEAR, MONTH - 10, 5 + Math.floor(rnd() * 10)));
    addKey({
      service: "OpenRouter",
      label: `${team.name} shared proxy key`,
      masked_key: masked("demo-key-"),
      full_key: `demo-openrouter-${team.id}-full`,
      team_id: team.id,
      project_id: null,
      provider_hash: `demo-or-${team.id}`,
      limit_usd: 500,
      scope: `${team.name} — division wide`,
      status: "active",
      is_emergency: false,
      emergency_confirmed: false,
      created_by: ADMIN_EMAIL,
      created_on: created.toISOString().slice(0, 10),
      created_at: created.toISOString(),
    });
    // Anthropic workspace per division — this is what the workspace charts read.
    addKey({
      service: "Anthropic",
      label: `${team.name} workspace`,
      masked_key: masked("sk-ant-"),
      full_key: `demo-anthropic-${team.id}-full`,
      team_id: team.id,
      project_id: null,
      provider_hash: `wrkspc_demo_${team.id.replace("team-", "")}`,
      limit_usd: 600,
      scope: `${team.name} — division wide`,
      status: "active",
      is_emergency: false,
      emergency_confirmed: false,
      created_by: ADMIN_EMAIL,
      created_on: created.toISOString().slice(0, 10),
      created_at: created.toISOString(),
    });
  }

  for (const p of PROJECT_SEEDS) {
    if (p.status !== "approved") continue;
    const created = new Date(Date.UTC(YEAR, MONTH - p.monthsAgo, safeDay(p.monthsAgo, 6 + Math.floor(rnd() * 15))));
    if (p.wants.includes("openrouter")) {
      addKey({
        service: "OpenRouter",
        label: `${p.name} proxy key`,
        masked_key: masked("demo-key-"),
        full_key: `demo-openrouter-${p.id}-full`,
        team_id: p.team,
        project_id: p.id,
        provider_hash: `demo-or-${p.id}`,
        limit_usd: p.limit,
        scope: `${p.name} only`,
        status: "active",
        is_emergency: false,
        emergency_confirmed: false,
        created_by: p.owner,
        created_on: created.toISOString().slice(0, 10),
        created_at: created.toISOString(),
      });
    }
    if (p.wants.includes("openai")) {
      addKey({
        service: "OpenAI",
        label: `${p.name} project`,
        masked_key: masked("sk-"),
        full_key: `demo-openai-${p.id}-full`,
        team_id: p.team,
        project_id: p.id,
        provider_hash: `proj_demo_${p.id.replace("proj-", "")}`,
        limit_usd: p.limit,
        scope: `${p.name} only`,
        status: "active",
        is_emergency: false,
        emergency_confirmed: false,
        created_by: p.owner,
        created_on: created.toISOString().slice(0, 10),
        created_at: created.toISOString(),
      });
    }
    // Two approved projects are deliberately left without a key they were
    // approved for, so the "additional key requests" queue is not empty.
    const OUTSTANDING = new Set(["proj-cobalt", "proj-beacon"]);
    if (p.wants.includes("anthropic") && !OUTSTANDING.has(p.id)) {
      addKey({
        service: "Anthropic",
        label: `${p.name} workspace`,
        masked_key: masked("sk-ant-"),
        full_key: `demo-anthropic-${p.id}-full`,
        team_id: p.team,
        project_id: p.id,
        provider_hash: `wrkspc_demo_${p.id.replace("proj-", "")}`,
        limit_usd: p.limit,
        scope: `${p.name} only`,
        status: "active",
        is_emergency: false,
        emergency_confirmed: false,
        created_by: p.owner,
        created_on: created.toISOString().slice(0, 10),
        created_at: created.toISOString(),
      });
    }
    if (p.wants.includes("resend") && !OUTSTANDING.has(p.id)) {
      addKey({
        service: "Resend",
        label: `${p.name} mailer key`,
        masked_key: masked("re_"),
        full_key: `demo-resend-${p.id}-full`,
        team_id: p.team,
        project_id: p.id,
        provider_hash: null,
        limit_usd: null,
        scope: `${p.name} only`,
        status: "active",
        is_emergency: false,
        emergency_confirmed: false,
        created_by: p.owner,
        created_on: created.toISOString().slice(0, 10),
        created_at: created.toISOString(),
      });
    }
    if (p.wants.includes("gemini")) {
      addKey({
        service: "Gemini",
        label: `${p.name} GCP key`,
        masked_key: masked("AIza"),
        full_key: `demo-gemini-${p.id}-full`,
        team_id: p.team,
        project_id: p.id,
        provider_hash: `demo-gcp-${p.id.replace("proj-", "")}`,
        limit_usd: p.limit,
        scope: `${p.name} only`,
        status: "active",
        is_emergency: false,
        emergency_confirmed: false,
        created_by: p.owner,
        created_on: created.toISOString().slice(0, 10),
        created_at: created.toISOString(),
      });
    }
  }

  // A key still waiting for the administrator to paste the issued secret.
  addKey({
    service: "OpenAI",
    label: "Fathom Churn Explainer project",
    masked_key: "(awaiting key)",
    full_key: null,
    team_id: "team-data",
    project_id: "proj-fathom",
    provider_hash: "proj_demo_fathom",
    limit_usd: 280,
    scope: "Fathom Churn Explainer only",
    status: "awaiting_key",
    is_emergency: false,
    emergency_confirmed: false,
    created_by: ADMIN_EMAIL,
    created_on: dateOnly(YEAR, MONTH, Math.max(1, TODAY - 2)),
    created_at: iso(YEAR, MONTH, Math.max(1, TODAY - 2), 11),
  });

  // Two emergency keys — one already reviewed, one still awaiting confirmation.
  addKey({
    service: "OpenRouter",
    label: "Signal Ad Variant Tester proxy key (emergency)",
    masked_key: masked("demo-key-"),
    full_key: "demo-openrouter-emergency-1-full",
    team_id: "team-growth",
    project_id: "proj-signal",
    provider_hash: "demo-or-emergency-1",
    limit_usd: 60,
    scope: "Signal Ad Variant Tester only (emergency issue)",
    status: "active",
    is_emergency: true,
    emergency_confirmed: false,
    emergency_reason: "Paid campaign goes live tomorrow and the approval queue will not clear in time.",
    emergency_requested_at: iso(YEAR, MONTH, Math.max(1, TODAY - 1), 16),
    created_by: "leo.dubois@example.test",
    created_on: dateOnly(YEAR, MONTH, Math.max(1, TODAY - 1)),
    created_at: iso(YEAR, MONTH, Math.max(1, TODAY - 1), 16),
  });
  addKey({
    service: "OpenRouter",
    label: "Wayfinder Research Digest proxy key (emergency)",
    masked_key: masked("demo-key-"),
    full_key: "demo-openrouter-emergency-2-full",
    team_id: "team-product",
    project_id: "proj-wayfinder",
    provider_hash: "demo-or-emergency-2",
    limit_usd: 100,
    scope: "Wayfinder Research Digest only (emergency issue)",
    status: "active",
    is_emergency: true,
    emergency_confirmed: true,
    emergency_confirmed_by: ADMIN_EMAIL,
    emergency_confirmed_at: iso(YEAR, MONTH - 1, 22, 10),
    emergency_reason: "Research readout was moved forward by a week.",
    emergency_requested_at: iso(YEAR, MONTH - 1, 21, 15),
    created_by: "oliver.frank@example.test",
    created_on: dateOnly(YEAR, MONTH - 1, 21),
    created_at: iso(YEAR, MONTH - 1, 21, 15),
  });

  // Stale keys: issued long ago, never copied. These drive the cleanup screen.
  for (const [i, team] of [TEAMS[2], TEAMS[4]].entries()) {
    addKey({
      service: "OpenRouter",
      label: `${team.name} pilot key (unused)`,
      masked_key: masked("demo-key-"),
      full_key: `demo-openrouter-stale-${i}-full`,
      team_id: team.id,
      project_id: null,
      provider_hash: `demo-or-stale-${i}`,
      limit_usd: 50,
      scope: `${team.name} — pilot`,
      status: "active",
      is_emergency: false,
      emergency_confirmed: false,
      created_by: ADMIN_EMAIL,
      created_on: dateOnly(YEAR, MONTH - 8, 12),
      created_at: iso(YEAR, MONTH - 8, 12),
    });
  }

  // One revoked key, so the revoked state is visible in the table.
  addKey({
    service: "Anthropic",
    label: "Harbor Vendor Screening key",
    masked_key: masked("sk-ant-"),
    full_key: null,
    team_id: "team-ops",
    project_id: "proj-harbor",
    provider_hash: "wrkspc_demo_harbor",
    limit_usd: 400,
    scope: "Harbor Vendor Screening only",
    status: "revoked",
    is_emergency: false,
    emergency_confirmed: false,
    created_by: "clara.mendes@example.test",
    created_on: dateOnly(YEAR, MONTH - 2, 9),
    created_at: iso(YEAR, MONTH - 2, 9),
  });

  // ------------------------------------------------------------- usage logs

  const usageLogs: Row[] = [];
  let usageCounter = 0;
  function addUsage(row: Row) {
    usageCounter += 1;
    usageLogs.push({ id: `usage-${String(usageCounter).padStart(5, "0")}`, ...row });
  }

  // Account-level providers record a running month-to-date total, one row per
  // day. Aggregation reads only the latest row inside a period.
  const ACCOUNT_PROVIDERS = [
    { provider: "OpenRouter", via: "OpenRouter", monthly: 618, drift: 0.06 },
    { provider: "OpenAI (Primary Account)", via: "OpenAI Direct", monthly: 742, drift: 0.08 },
    { provider: "Gemini (GCP)", via: "Gemini (GCP)", monthly: 205, drift: 0.11 },
    { provider: "Vercel", via: "Vercel Billing API", monthly: 268, drift: 0.04 },
    { provider: "Anthropic (Promotional Credits)", via: "Anthropic Direct", monthly: 96, drift: 0.15 },
  ];

  const WORKSPACE_SHARE: Record<string, number> = {
    "team-platform": 312,
    "team-data": 244,
    "team-success": 168,
    "team-product": 121,
    "team-growth": 86,
    "team-ops": 49,
  };

  // Thirteen closed months, each represented by a single end-of-month row.
  for (let back = 13; back >= 1; back--) {
    const start = new Date(Date.UTC(YEAR, MONTH - back, 1));
    const end = new Date(Date.UTC(YEAR, MONTH - back + 1, 1) - 60_000);
    // Spend grows gently over time, with a little month-to-month noise.
    const growth = 0.62 + (13 - back) * 0.031;
    for (const p of ACCOUNT_PROVIDERS) {
      const noise = 1 + (rnd() - 0.5) * p.drift * 2;
      addUsage({
        provider: p.provider,
        model: "ALL",
        tokens_in: null,
        tokens_out: null,
        cost_usd: Number((p.monthly * growth * noise).toFixed(2)),
        occurred_at: end.toISOString(),
        via: p.via,
        team_id: null,
      });
    }
    for (const team of TEAMS) {
      const noise = 1 + (rnd() - 0.5) * 0.24;
      addUsage({
        provider: `Anthropic (${team.name} Workspace)`,
        model: "ALL",
        tokens_in: null,
        tokens_out: null,
        cost_usd: Number((WORKSPACE_SHARE[team.id] * growth * noise).toFixed(2)),
        occurred_at: end.toISOString(),
        via: "Anthropic Workspace",
        team_id: team.id,
      });
    }
    void start;
  }

  // Current month: a daily cumulative row so sparklines and forecasts work.
  // The running total is a fraction of the *whole* month, so month-to-date on
  // day 5 is five days' worth — not the entire monthly budget.
  for (let day = 1; day <= ELAPSED; day++) {
    const share = day / DAYS_IN_MONTH;
    for (const p of ACCOUNT_PROVIDERS) {
      addUsage({
        provider: p.provider,
        model: "ALL",
        tokens_in: null,
        tokens_out: null,
        cost_usd: Number((p.monthly * share * (0.94 + rnd() * 0.12)).toFixed(2)),
        occurred_at: iso(YEAR, MONTH, day, 23, 30),
        via: p.via,
        team_id: null,
      });
    }
    for (const team of TEAMS) {
      addUsage({
        provider: `Anthropic (${team.name} Workspace)`,
        model: "ALL",
        tokens_in: null,
        tokens_out: null,
        cost_usd: Number((WORKSPACE_SHARE[team.id] * share * (0.93 + rnd() * 0.14)).toFixed(2)),
        occurred_at: iso(YEAR, MONTH, day, 23, 30),
        via: "Anthropic Workspace",
        team_id: team.id,
      });
    }
  }

  // Console CSV upload rows are additive: one row per day, model and agent.
  // These populate the token charts on the Anthropic and Claude screens.
  const UPLOAD_MONTH_OFFSET = 1;
  const uploadYear = new Date(Date.UTC(YEAR, MONTH - UPLOAD_MONTH_OFFSET, 1)).getUTCFullYear();
  const uploadMonth = new Date(Date.UTC(YEAR, MONTH - UPLOAD_MONTH_OFFSET, 1)).getUTCMonth();
  const uploadDays = new Date(Date.UTC(uploadYear, uploadMonth + 1, 0)).getUTCDate();
  const MODELS = ["claude-sonnet-4-5", "claude-opus-4-1", "claude-haiku-4-5"];
  const AGENTS = ["Claude Code", "Atlas Release Notes", "Sentinel Log Triage"];
  for (let day = 1; day <= uploadDays; day++) {
    const weekday = new Date(Date.UTC(uploadYear, uploadMonth, day)).getUTCDay();
    const workday = weekday !== 0 && weekday !== 6;
    for (const model of MODELS) {
      for (const agent of AGENTS) {
        const base = model === "claude-opus-4-1" ? 42_000 : model === "claude-sonnet-4-5" ? 180_000 : 320_000;
        const scale = (workday ? 1 : 0.22) * (0.6 + rnd() * 0.8);
        addUsage({
          provider: CLAUDE_UPLOAD_PROVIDER,
          model,
          tokens_in: Math.round(base * scale),
          tokens_out: Math.round(base * scale * 0.28),
          cost_usd: null,
          occurred_at: iso(uploadYear, uploadMonth, day, 12),
          via: agent,
          team_id: null,
        });
      }
    }
  }

  // Claude Code analytics rows: per-person daily activity for the current month.
  for (let day = 1; day <= ELAPSED; day++) {
    const weekday = new Date(Date.UTC(YEAR, MONTH, day)).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    for (const person of PEOPLE.slice(0, 8)) {
      if (rnd() > 0.72) continue;
      const tokens = Math.round(40_000 + rnd() * 260_000);
      const outTokens = Math.round(tokens * 0.3);
      addUsage({
        provider: CLAUDE_CODE_ANALYTICS_PROVIDER,
        model: rnd() > 0.5 ? "claude-sonnet-4-5" : "claude-haiku-4-5",
        tokens_in: tokens,
        tokens_out: outTokens,
        cost_usd: Number(((tokens / 1_000_000) * 3 + (outTokens / 1_000_000) * 15).toFixed(4)),
        occurred_at: iso(YEAR, MONTH, day, 13),
        via: person.email,
        team_id: person.team,
      });
    }
  }

  // Fireflies rows are stored as minutes in the token columns.
  for (let back = 2; back >= 0; back--) {
    for (const person of PEOPLE.slice(6, 14)) {
      addUsage({
        provider: "Fireflies",
        model: "ALL",
        tokens_in: Math.round(120 + rnd() * 640),
        tokens_out: Math.round(4 + rnd() * 26),
        cost_usd: null,
        occurred_at: iso(YEAR, MONTH - back, 27, 8),
        via: person.email,
        team_id: person.team,
      });
    }
  }

  // Supabase activity rows for the infrastructure usage screen.
  for (let day = 1; day <= ELAPSED; day++) {
    addUsage({
      provider: "Supabase",
      model: "ALL",
      tokens_in: Math.round(8_000 + rnd() * 24_000),
      tokens_out: Math.round(2_000 + rnd() * 9_000),
      cost_usd: null,
      occurred_at: iso(YEAR, MONTH, day, 22),
      via: "Supabase Management API",
      team_id: null,
    });
  }

  // ---------------------------------------------------------- subscriptions

  const SUBSCRIPTION_SEEDS: Array<[string, string, string, number, string]> = [
    ["sub-claude-team", "Claude Team", "AI Assistant", 1_820_000, "team-platform"],
    ["sub-chatgpt-business", "ChatGPT Business", "AI Assistant", 1_140_000, "team-product"],
    ["sub-copilot", "GitHub Copilot Business", "Developer Tooling", 640_000, "team-platform"],
    ["sub-fireflies", "Fireflies Business", "Meeting Notes", 410_000, "team-success"],
    ["sub-supabase", "Supabase Pro", "Infrastructure", 380_000, "team-platform"],
    ["sub-vercel", "Vercel Pro", "Infrastructure", 350_000, "team-platform"],
    ["sub-figma", "Figma Organization", "Design", 720_000, "team-product"],
    ["sub-notion", "Notion Business AI", "Knowledge Base", 530_000, "team-ops"],
    ["sub-perplexity", "Perplexity Enterprise", "Research", 290_000, "team-growth"],
    ["sub-descript", "Descript Pro", "Content", 180_000, "team-growth"],
    ["sub-linear", "Linear Business", "Project Tracking", 260_000, "team-platform"],
    ["sub-hex", "Hex Professional", "Analytics", 470_000, "team-data"],
    ["sub-elicit", "Elicit Plus", "Research", 150_000, "team-data"],
    ["sub-intercom", "Intercom Fin", "Support Automation", 880_000, "team-success"],
  ];
  const subscriptions: Row[] = SUBSCRIPTION_SEEDS.map(([id, name, category, cost, team]) => ({
    id,
    name,
    category,
    team_id: team,
    monthly_cost_krw: cost,
    owner_name: PEOPLE.find((p) => p.team === team && p.lead)?.name ?? ADMIN_NAME,
  }));

  // ---------------------------------------------------------------- payments

  const payments: Row[] = [];
  let paymentCounter = 0;
  for (let back = 5; back >= 0; back--) {
    const billedMonth = monthKey(back);
    for (const sub of SUBSCRIPTION_SEEDS) {
      paymentCounter += 1;
      payments.push({
        id: `pay-${String(paymentCounter).padStart(4, "0")}`,
        team_id: sub[4],
        amount_krw: Math.round(sub[3] * (0.97 + rnd() * 0.06)),
        service_name: sub[1],
        billed_month: billedMonth,
      });
    }
  }

  // ------------------------------------------------------------------ agents

  const agents: Row[] = PROJECT_SEEDS.filter((p) => p.status === "approved").map((p, i) => ({
    id: `agent-${String(i + 1).padStart(3, "0")}`,
    name: `${p.name} agent`,
    team_id: p.team,
    project_id: p.id,
  }));

  // -------------------------------------------------------------- team leads

  const teamLeads: Row[] = PEOPLE.filter((p) => p.lead).map((p, i) => ({
    id: `lead-${String(i + 1).padStart(3, "0")}`,
    team_id: p.team,
    email: p.email,
    added_by: ADMIN_EMAIL,
  }));

  // ------------------------------------------------------------- audit trail

  const keyCopyLog: Row[] = [];
  const copyPurposes = [
    "Local development on the ingestion worker",
    "Staging deployment for the weekly release",
    "Reproducing a customer-reported failure",
    "Scheduled batch run for the nightly digest",
    "Prototype spike before the design review",
    "Rotating the value stored in the CI secret store",
  ];
  // Every active key except the deliberately abandoned pilot keys has been
  // copied at least once, so the stale-key screen surfaces exactly the keys
  // that were issued and then forgotten rather than flagging live ones.
  const copyableKeys = apiKeys.filter((k) => k.status === "active" && !String(k.label).includes("unused"));
  for (const key of copyableKeys) {
    const person = PEOPLE[Math.floor(rnd() * PEOPLE.length)];
    const when = new Date(now.getTime() - Math.floor(rnd() * 40) * 86400000);
    keyCopyLog.push({
      id: `copy-seed-${keyCopyLog.length + 1}`,
      api_key_id: key.id,
      project_id: key.project_id,
      copied_by: person.email,
      purpose: copyPurposes[Math.floor(rnd() * copyPurposes.length)],
      copied_at: when.toISOString(),
    });
  }
  for (let i = 0; i < 48; i++) {
    const key = copyableKeys[Math.floor(rnd() * copyableKeys.length)];
    const person = PEOPLE[Math.floor(rnd() * PEOPLE.length)];
    const daysBack = Math.floor(rnd() * 75);
    const when = new Date(now.getTime() - daysBack * 86400000);
    keyCopyLog.push({
      id: `copy-${String(keyCopyLog.length + 1).padStart(3, "0")}`,
      api_key_id: key.id,
      project_id: key.project_id,
      copied_by: person.email,
      purpose: copyPurposes[Math.floor(rnd() * copyPurposes.length)],
      copied_at: when.toISOString(),
    });
  }

  const loginLog: Row[] = [];
  for (let i = 0; i < 120; i++) {
    const person = i % 9 === 0 ? { email: ADMIN_EMAIL } : PEOPLE[Math.floor(rnd() * PEOPLE.length)];
    const when = new Date(now.getTime() - Math.floor(rnd() * 45) * 86400000 - Math.floor(rnd() * 8) * 3600000);
    loginLog.push({
      id: `login-${String(i + 1).padStart(3, "0")}`,
      email: person.email,
      logged_in_at: when.toISOString(),
    });
  }

  // --------------------------------------------------------- top-up requests

  const topupRequests: Row[] = [
    {
      id: "topup-001",
      requester_name: "Priya Nair",
      team_id: "team-data",
      project_id: "proj-cascade",
      reason: "Overnight anomaly volume doubled after the new pipeline landed, and the monthly limit will be reached before the period ends.",
      requested_amount: 200,
      requested_at: iso(YEAR, MONTH, Math.max(1, TODAY - 1), 9),
      status: "pending",
    },
    {
      id: "topup-002",
      requester_name: "Noah Bergstrom",
      team_id: "team-success",
      project_id: "proj-relay",
      reason: "Support volume is elevated during the migration window and handover summaries are running roughly 40% above plan.",
      requested_amount: 120,
      requested_at: iso(YEAR, MONTH, Math.max(1, TODAY - 3), 14),
      status: "pending",
    },
    {
      id: "topup-003",
      requester_name: "Alex Park",
      team_id: "team-platform",
      project_id: "proj-sentinel",
      reason: "Incident retrospective backlog cleared in a single week, which consumed most of the monthly allowance.",
      requested_amount: 150,
      requested_at: iso(YEAR, MONTH - 1, 18, 11),
      status: "approved",
    },
    {
      id: "topup-004",
      requester_name: "Leo Dubois",
      team_id: "team-growth",
      project_id: "proj-signal",
      reason: "Additional creative variants requested for an unplanned campaign.",
      requested_amount: 300,
      requested_at: iso(YEAR, MONTH - 1, 6, 16),
      status: "rejected",
    },
    {
      id: "topup-005",
      requester_name: "Mina Lee",
      team_id: "team-product",
      project_id: "proj-loom",
      reason: "Accessibility sweep across the full component library ahead of the design-system release.",
      requested_amount: 80,
      requested_at: iso(YEAR, MONTH - 2, 24, 10),
      status: "approved",
    },
  ];

  // ------------------------------------------------------- subscription usage

  const subscriptionUsageLog: Row[] = [
    { id: "subuse-001", subscription_id: "sub-claude-team", project_id: "proj-atlas", used_by: "alex.park@example.test", purpose: "Drafting the sprint changelog", used_at: iso(YEAR, MONTH, Math.max(1, TODAY - 2), 10) },
    { id: "subuse-002", subscription_id: "sub-chatgpt-business", project_id: "proj-palette", used_by: "hana.kim@example.test", purpose: "Empty-state copy exploration", used_at: iso(YEAR, MONTH, Math.max(1, TODAY - 4), 15) },
    { id: "subuse-003", subscription_id: "sub-fireflies", project_id: "proj-relay", used_by: "noah.bergstrom@example.test", purpose: "Recording the weekly escalation review", used_at: iso(YEAR, MONTH - 1, 19, 9) },
    { id: "subuse-004", subscription_id: "sub-hex", project_id: "proj-cascade", used_by: "tomas.vidal@example.test", purpose: "Anomaly dashboard rebuild", used_at: iso(YEAR, MONTH - 1, 11, 13) },
    { id: "subuse-005", subscription_id: "sub-notion", project_id: "proj-compass", used_by: "clara.mendes@example.test", purpose: "Handbook revision cross-check", used_at: iso(YEAR, MONTH - 2, 8, 11) },
  ];

  // ------------------------------------------------------- name change audit

  const projectNameChanges: Row[] = [
    { id: "rename-001", project_id: "proj-atlas", old_name: "Changelog Helper", new_name: "Atlas Release Notes", reason: "Aligned with the internal service naming scheme.", changed_by: "alex.park@example.test", changed_at: iso(YEAR, MONTH - 4, 12, 10) },
    { id: "rename-002", project_id: "proj-relay", old_name: "Ticket Summary Bot", new_name: "Relay Ticket Summaries", reason: "Renamed after the tool moved out of the pilot phase.", changed_by: "noah.bergstrom@example.test", changed_at: iso(YEAR, MONTH - 3, 5, 16) },
  ];

  // ------------------------------------------------------------ FX and money

  const exchangeRates: Row[] = [];
  for (let back = 20; back >= 0; back--) {
    const d = new Date(now.getTime() - back * 86400000);
    exchangeRates.push({
      rate_date: d.toISOString().slice(0, 10),
      usd_krw: Number((1_338 + Math.sin(back / 3) * 22 + rnd() * 9).toFixed(2)),
      source: "naver",
      fetched_at: d.toISOString(),
    });
  }

  const freeCredits: Row[] = [
    { id: "credit-001", provider: "Anthropic", amount_usd: 500, granted_on: dateOnly(YEAR, MONTH - 3, 14), expires_on: dateOnly(YEAR, MONTH + 3, 14), note: "Startup programme credit, applied to the promotional account." },
    { id: "credit-002", provider: "Google Cloud", amount_usd: 300, granted_on: dateOnly(YEAR, MONTH - 6, 2), expires_on: dateOnly(YEAR, MONTH + 6, 2), note: "Trial credit attached to the analytics billing account." },
    { id: "credit-003", provider: "OpenAI", amount_usd: 150, granted_on: dateOnly(YEAR, MONTH - 8, 20), expires_on: dateOnly(YEAR, MONTH - 2, 20), note: "Expired evaluation credit, retained for the audit trail." },
  ];

  // ---------------------------------------------------- reconciliation & reports

  const reconciliations: Row[] = [1, 2, 3].map((back) => {
    const tracked = 7_950_000 + Math.round(rnd() * 240_000);
    const actual = tracked + Math.round((rnd() - 0.4) * 320_000);
    return {
      id: `recon-${back}`,
      period_label: monthKey(back),
      tracked_total_krw: tracked,
      actual_total_krw: actual,
      diff_krw: actual - tracked,
      note:
        back === 1
          ? "Difference traced to an annual design-tool renewal that was billed in a single instalment."
          : back === 2
            ? "Matched after the support-automation invoice was reclassified to Customer Success."
            : null,
      confirmed_by: ADMIN_EMAIL,
      created_at: iso(YEAR, MONTH - back + 1, back === 1 ? Math.min(4, TODAY) : 4, 10),
    };
  });

  const reportContent = (period: string, headline: string) =>
    JSON.stringify({
      summary: headline,
      teamHighlights:
        "Platform Engineering remains the largest consumer at roughly a third of API spend, driven by Sentinel Log Triage. Data Science grew fastest month over month as Cascade Anomaly Notes moved from pilot to daily operation. Operations and Customer Success both stayed within their approved limits.",
      modelUsage:
        "Sonnet-class models account for the majority of token volume, with Opus reserved for incident analysis and long-context review. Haiku handles the high-frequency classification steps, which keeps unit costs flat even as request volume rises.",
      suggestions: [
        "Move the Quarry Schema Assistant workload to a smaller model — its prompts are short and highly structured.",
        "Two pilot keys have not been copied in over eight weeks; revoking them would reduce the active key surface.",
        "Consider a shared limit for Growth Marketing rather than per-project limits, since its projects rarely run concurrently.",
      ],
      nextChecks: [
        "Confirm whether the Data Science increase is sustained or tied to the one-off pipeline migration.",
        "Review the two emergency issues from this period and decide whether either should become a standing approval.",
        "Re-run reconciliation once the annual design-tool renewal clears.",
      ],
    });

  const reports: Row[] = [
    {
      id: "report-001",
      period_label: monthKey(1),
      content: reportContent(monthKey(1), "API spend rose 9% month over month while subscription spend held flat. The increase is concentrated in Data Science, where anomaly explanation moved into daily production use. No limit breaches occurred, and one emergency key was issued and later confirmed."),
      anomalies: [],
      generated_by: "cron:demo-report-writer",
      created_at: iso(YEAR, MONTH, Math.min(2, TODAY), 6),
    },
    {
      id: "report-002",
      period_label: monthKey(2),
      content: reportContent(monthKey(2), "Spend was essentially flat against the prior period. Growth Marketing reduced usage after the campaign cycle closed, offsetting a modest increase in Platform Engineering. One project was rejected at review because its requested limit exceeded its stated scope."),
      anomalies: [
        {
          label: "Signal Ad Variant Tester proxy key (emergency)",
          teamName: "Growth Marketing",
          projectName: "Signal Ad Variant Tester",
          reason: "A single day accounted for more than 80% of the period's usage on this key",
          latestDayUsage: 41.8,
          baselineDailyUsage: 1.2,
        },
      ],
      generated_by: `manual:${ADMIN_EMAIL} · demo-report-writer`,
      created_at: iso(YEAR, MONTH - 1, 2, 6),
    },
  ];

  // ------------------------------------------------------- provider accounts

  const providerAccounts: Row[] = [
    { id: "acct-001", provider: "anthropic", kind: "admin_cost", label: "Core Platform Account", secret_value: "demo-anthropic-admin-core", created_by: ADMIN_EMAIL, created_at: iso(YEAR, MONTH - 9, 3) },
    { id: "acct-002", provider: "anthropic", kind: "admin_cost", label: "Promotional Credits", secret_value: "demo-anthropic-admin-promo", created_by: ADMIN_EMAIL, created_at: iso(YEAR, MONTH - 5, 17) },
    { id: "acct-003", provider: "openai", kind: "admin_cost", label: "Primary Account", secret_value: "demo-openai-admin-primary", created_by: ADMIN_EMAIL, created_at: iso(YEAR, MONTH - 9, 3) },
    { id: "acct-004", provider: "openai", kind: "chat", label: "Portal assistant", secret_value: "demo-openai-chat", created_by: ADMIN_EMAIL, created_at: iso(YEAR, MONTH - 7, 21) },
    { id: "acct-005", provider: "openrouter", kind: "provisioning", label: "Proxy key provisioning", secret_value: "demo-openrouter-provisioning", created_by: ADMIN_EMAIL, created_at: iso(YEAR, MONTH - 10, 8) },
    { id: "acct-006", provider: "openrouter", kind: "usage_key", label: "Account usage", secret_value: "demo-openrouter-usage", created_by: ADMIN_EMAIL, created_at: iso(YEAR, MONTH - 10, 8) },
    { id: "acct-007", provider: "gemini", kind: "llm", label: "Monthly report writer", secret_value: "demo-gemini-llm", created_by: ADMIN_EMAIL, created_at: iso(YEAR, MONTH - 4, 2) },
    { id: "acct-008", provider: "vercel", kind: "usage_key", label: "Billing export", secret_value: "demo-vercel-billing", created_by: ADMIN_EMAIL, created_at: iso(YEAR, MONTH - 6, 12) },
    { id: "acct-009", provider: "fireflies", kind: "usage_key", label: "Workspace admin", secret_value: "demo-fireflies-admin", created_by: ADMIN_EMAIL, created_at: iso(YEAR, MONTH - 6, 12) },
  ];

  // -------------------------------------------------------- portal settings

  const analyticsMonth = monthKey(UPLOAD_MONTH_OFFSET);
  const analyticsFrom = dateOnly(uploadYear, uploadMonth, 1);
  const analyticsTo = dateOnly(uploadYear, uploadMonth, uploadDays);

  const memberRows = PEOPLE.map((person, i) => {
    const active = i < 13;
    const daysActive = active ? 8 + Math.floor(rnd() * 14) : 0;
    const chats = active ? 40 + Math.floor(rnd() * 260) : 0;
    const codeSessions = active ? 6 + Math.floor(rnd() * 48) : 0;
    return {
      name: person.name,
      email: person.email,
      role: person.lead ? "Admin" : "Member",
      seatTier: active ? "Premium" : "Standard",
      lastActive: active ? dateOnly(uploadYear, uploadMonth, Math.max(1, uploadDays - Math.floor(rnd() * 6))) : null,
      daysActive,
      chats,
      messages: chats * (3 + Math.floor(rnd() * 5)),
      projectsCreated: active ? Math.floor(rnd() * 6) : 0,
      pullRequests: active ? Math.floor(rnd() * 9) : 0,
      codeSessions,
      fileEdits: codeSessions * (4 + Math.floor(rnd() * 12)),
      coworkSessions: active ? Math.floor(rnd() * 14) : 0,
      artifactsCreated: active ? Math.floor(rnd() * 22) : 0,
      estimatedSpendUsd: Number((active ? 12 + rnd() * 84 : 0).toFixed(2)),
    };
  });

  const memberAnalytics = {
    month: analyticsMonth,
    dateRange: { from: analyticsFrom, to: analyticsTo },
    members: memberRows,
    seatCount: memberRows.length,
    activeCount: memberRows.filter((m) => m.daysActive > 0).length,
    idleCount: memberRows.filter((m) => m.daysActive === 0).length,
    totalSpendUsd: Number(memberRows.reduce((sum, m) => sum + m.estimatedSpendUsd, 0).toFixed(2)),
  };

  const claudeCodeActivity = {
    month: analyticsMonth,
    dateRange: { from: analyticsFrom, to: analyticsTo },
    skillsInUse: 9,
    knownMcpServers: 4,
    toolUsage: [
      { tool: "Edit", invocations: 4_812, success: 4_690, error: 122 },
      { tool: "Read", invocations: 9_204, success: 9_188, error: 16 },
      { tool: "Bash", invocations: 3_540, success: 3_301, error: 239 },
      { tool: "Grep", invocations: 2_866, success: 2_852, error: 14 },
      { tool: "Write", invocations: 1_407, success: 1_381, error: 26 },
      { tool: "WebFetch", invocations: 612, success: 559, error: 53 },
    ],
    topSkills: [
      { name: "changelog-draft", users: 7, invocations: 318 },
      { name: "incident-summary", users: 5, invocations: 264 },
      { name: "schema-review", users: 4, invocations: 141 },
      { name: "test-scaffold", users: 6, invocations: 128 },
      { name: "doc-sync", users: 3, invocations: 96 },
    ],
    topMcpServers: [
      { name: "internal-docs", users: 9, invocations: 486 },
      { name: "issue-tracker", users: 6, invocations: 271 },
      { name: "metrics-store", users: 4, invocations: 158 },
      { name: "design-tokens", users: 2, invocations: 44 },
    ],
    featureAdoption: [
      { name: "Plan mode", users: 11, pct: 65 },
      { name: "Custom skills", users: 9, pct: 53 },
      { name: "MCP servers", users: 8, pct: 47 },
      { name: "Subagents", users: 5, pct: 29 },
      { name: "Hooks", users: 3, pct: 18 },
    ],
  };

  const portalSettings: Row[] = [
    {
      key: "time_saved_rates",
      value: JSON.stringify({
        minutesPerPr: 150,
        minutesPerChat: 4,
        minutesPerCodeSession: 10,
        minutesPerCoworkSession: 10,
        minutesPerArtifact: 5,
      }),
      updated_by: ADMIN_EMAIL,
      updated_at: iso(YEAR, MONTH - 1, 12),
    },
    {
      key: `member_analytics:${analyticsMonth}`,
      value: JSON.stringify(memberAnalytics),
      updated_by: ADMIN_EMAIL,
      updated_at: iso(YEAR, MONTH, Math.min(2, TODAY), 8),
    },
    {
      key: `claude_code_activity:${analyticsMonth}`,
      value: JSON.stringify(claudeCodeActivity),
      updated_by: ADMIN_EMAIL,
      updated_at: iso(YEAR, MONTH, Math.min(2, TODAY), 8),
    },
  ];

  return {
    teams,
    projects,
    api_keys: apiKeys,
    usage_logs: usageLogs,
    portal_settings: portalSettings,
    subscriptions,
    provider_accounts: providerAccounts,
    key_copy_log: keyCopyLog,
    topup_requests: topupRequests,
    team_leads: teamLeads,
    reports,
    subscription_usage_log: subscriptionUsageLog,
    login_log: loginLog,
    reconciliations,
    project_name_changes: projectNameChanges,
    payments,
    exchange_rates: exchangeRates,
    free_credits: freeCredits,
    agents,
  };
}

export const DEMO_PEOPLE = PEOPLE;
export const DEMO_TEAMS = TEAMS;
