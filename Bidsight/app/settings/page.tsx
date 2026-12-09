import { brand } from "@/lib/brand";
import type { OutcomeRow } from "@/lib/calibration";
import { effectiveDocuments } from "@/lib/documents";
import {
  listAwards,
  listDashboard,
  listKeywordsWithStats,
  type KeywordWithStats,
} from "@/lib/store";
import { currentScope } from "@/lib/workspace";
import PageHeader, { BackToDashboard } from "../components/page-header";
import KeywordSettings from "./keyword-settings";
import DocumentSettings from "./documents";
import Outcomes from "./outcomes";

export const dynamic = "force-dynamic";

const SUBTITLE = `What ${brand.name} collects, and how it scores what it finds`;

/**
 * Put award results next to our own scores.
 *
 * A tender only appears here once it has both a score and a settled outcome, so
 * the table stays small and honest rather than padded with rows that prove
 * nothing.
 */
async function buildOutcomes(tenantId: string): Promise<OutcomeRow[]> {
  const [rows, awards] = await Promise.all([
    listDashboard(tenantId, { includeExpired: true }),
    listAwards(),
  ]);
  const byId = new Map(awards.map((a) => [a.notice_id, a]));

  const out: OutcomeRow[] = [];
  for (const r of rows) {
    const award = byId.get(r.id);
    if (!award && !r.proposal_result) continue;
    out.push({
      noticeId: r.id,
      title: r.title,
      institution: r.notice_institution,
      closesAt: r.closes_at,
      total: r.total,
      maxPossible: r.max_possible,
      status: r.status,
      proposalResult: r.proposal_result,
      budget: r.budget_estimate ?? r.budget_amount ?? r.estimated_price,
      winner: award?.company ?? null,
      winnerAmount: award?.amount ?? null,
      openedAt: award?.opened_at ?? null,
    });
  }

  // Awards for tenders that predate the current feed still count as evidence.
  for (const a of awards) {
    if (byId.has(a.notice_id) && out.some((o) => o.noticeId === a.notice_id)) continue;
    if (out.some((o) => o.noticeId === a.notice_id)) continue;
    out.push({
      noticeId: a.notice_id,
      title: a.title,
      institution: null,
      closesAt: a.opened_at,
      total: null,
      maxPossible: null,
      status: null,
      proposalResult: null,
      budget: null,
      winner: a.company,
      winnerAmount: a.amount,
      openedAt: a.opened_at,
    });
  }

  return out.sort((x, y) => (y.openedAt ?? "").localeCompare(x.openedAt ?? ""));
}

export default async function SettingsPage() {
  const { tenant } = await currentScope();

  let keywords: KeywordWithStats[] = [];
  try {
    keywords = await listKeywordsWithStats(tenant.id);
  } catch {
    keywords = [];
  }

  // Show **what is actually being applied.** The operating workspace may still
  // be running from the repository files, and rendering a blank box would be a
  // lie about there being no rubric.
  const docs = effectiveDocuments(tenant);
  const outcomes = await buildOutcomes(tenant.id);

  return (
    /*
      The header sits at the top of the page. It used to be inside the keyword
      section, so scrolling past that section unstuck it and the header
      vanished — sticky only holds within its own parent.
    */
    <div className="min-h-screen bg-ink-50">
      <PageHeader title="Settings" subtitle={SUBTITLE} />
      {/*
        One continuous flow at full width. Side margins would trap a long
        keyword list and a rubric in a narrow column — this screen is scanned
        and edited, not read, so wider is better.
      */}
      <main id="main" tabIndex={-1} className="space-y-5 pb-24 pt-5">
        <Outcomes rows={outcomes} ourNames={[tenant.name]} />
        <KeywordSettings initial={keywords} />
        <DocumentSettings
          tenantName={tenant.name}
          initialCriteria={docs.criteria}
          initialProfile={docs.profile}
          usingFiles={docs.fromFiles}
        />
        <BackToDashboard />
      </main>
    </div>
  );
}
