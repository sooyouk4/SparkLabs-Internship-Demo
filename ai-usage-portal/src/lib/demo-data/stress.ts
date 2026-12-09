import type { Row } from "@/lib/demo-data/schema";

/**
 * Dev-only datasets for stress-testing the layout.
 *
 * The demo itself needs no configuration: with `DEMO_DATASET` unset — which is
 * every normal run and every production build — this module returns the seed
 * data untouched. It exists so the worst realistic value for each field can be
 * put through the real screens instead of being imagined.
 *
 *   DEMO_DATASET=worst  long names, long emails, huge figures, missing fields
 *   DEMO_DATASET=empty  no divisions, no projects, no usage
 *   DEMO_DATASET=one    a single division with a single project
 *   DEMO_DATASET=huge   1,000 divisions in one unpaginated table
 */
export type DemoDataset = "worst" | "empty" | "one" | "huge";

export function activeDataset(): DemoDataset | null {
  if (process.env.NODE_ENV === "production") return null;
  const v = process.env.DEMO_DATASET;
  return v === "worst" || v === "empty" || v === "one" || v === "huge" ? v : null;
}

const LONG_NAME =
  "Platform Engineering, Developer Experience & Internal Tooling (Seoul)";
const LONG_EMAIL =
  "bartholomew.fitzgerald-montgomery@northwind-labs-internal-platform.example.test";
const LONG_PROJECT =
  "Quarry Schema Assistant for Cross-Region Billing Reconciliation and Audit Export";

function emptyAll(seed: Record<string, Row[]>): Record<string, Row[]> {
  const out: Record<string, Row[]> = {};
  for (const table of Object.keys(seed)) out[table] = [];
  return out;
}

export function applyDataset(
  seed: Record<string, Row[]>,
  dataset: DemoDataset
): Record<string, Row[]> {
  if (dataset === "empty") return emptyAll(seed);

  if (dataset === "one") {
    const out = emptyAll(seed);
    out.teams = [seed.teams?.[0]].filter(Boolean) as Row[];
    const firstTeamId = out.teams[0]?.id;
    out.projects = (seed.projects ?? []).filter((p) => p.team_id === firstTeamId).slice(0, 1);
    return out;
  }

  if (dataset === "huge") {
    const out = { ...seed };
    const base = seed.teams?.[0];
    if (base) {
      out.teams = Array.from({ length: 1000 }, (_, i) => ({
        ...base,
        id: `stress-team-${i}`,
        name: `${base.name} ${i + 1}`,
      }));
    }
    return out;
  }

  // worst: the failures spread across the first rows, the way they turn up in
  // real data — one long value, one missing value, one extreme figure.
  const out = { ...seed };
  out.teams = (seed.teams ?? []).map((t, i) =>
    i === 0 ? { ...t, name: LONG_NAME } : i === 1 ? { ...t, name: "Qi" } : t
  );
  out.projects = (seed.projects ?? []).map((p, i) => {
    if (i === 0)
      return {
        ...p,
        name: LONG_PROJECT,
        owner_email: LONG_EMAIL,
        owner_name: "Aleksandra Wiśniewska-Kowalczyk",
        estimated_savings_krw: 9_876_543_210,
      };
    if (i === 1) return { ...p, name: "L", owner_name: "Jo", owner_email: "a@b.test" };
    if (i === 2) return { ...p, description: "", impact_note: null, estimated_savings_krw: 0 };
    if (i === 3) return { ...p, name: "Tổng hợp dữ liệu chi phí", estimated_savings_krw: 1 };
    return p;
  });
  out.usage_logs = (seed.usage_logs ?? []).map((u, i) =>
    i === 0 ? { ...u, cost_usd: 12480.5, total_tokens: 1_284_903 } : u
  );
  return out;
}
