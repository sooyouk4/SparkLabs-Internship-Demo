import { redirect } from "next/navigation";
import PortfolioView from "./view";
import { brand } from "@/lib/brand";
import { matchNotice } from "@/lib/match";
import { planTerms } from "@/lib/plan-terms";
import { listKeywordsByTenantOrPreset } from "@/lib/portfolio-data";
import { DEFAULT_TENANT_ID, listNoticeExcerpts, listOpenNotices, listSent, listTenants, sentKey } from "@/lib/store";
import { currentScope } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/**
 * Portfolio matching.
 *
 * The original approach was to pick a company and look at its list. That breaks
 * down as soon as there are more companies than you can click through.
 *
 * So it is inverted: **start from the tender and attach the companies it might
 * suit.** That is the actual job — you read down the list of tenders and think
 * "that one is for them".
 *
 * Matching is computed rather than screened (`lib/match.ts`). Full screening per
 * company per tender is quadratic, and the goal here is not a ranking but a
 * shortlist. Once it is narrowed, proper screening runs for the company chosen.
 */
export default async function PortfolioPage() {
  const { tenant } = await currentScope();
  // Operator only. Enforced on the server — hiding the menu leaves the address open.
  if (tenant.id !== DEFAULT_TENANT_ID) redirect("/");

  const [notices, tenants, keywordsBy, sent] = await Promise.all([
    listOpenNotices(200),
    listTenants(),
    listKeywordsByTenantOrPreset(),
    listSent(),
  ]);

  // A title like "Regional Support Programme 2026" reveals nothing. The
  // extracted scope of work does, and it is already parsed.
  const bodies = await listNoticeExcerpts(notices.map((n) => n.id));

  // We are not a candidate for our own hand-offs.
  const companies = tenants
    .filter((t) => t.id !== DEFAULT_TENANT_ID && t.status !== "suspended")
    .map((t) => ({
      id: t.id,
      name: t.name,
      keywords: keywordsBy.get(t.id) ?? [],
      scoring: t.scoring,
      profileMd: t.profileMd,
      // With a business plan attached, matching uses the company's own
      // vocabulary. Without one it falls back to keywords, which are mostly
      // preset seeds and therefore identical within a sector.
      planTerms: planTerms(t.businessPlanMd).map((p) => p.term),
      sectors: t.sectors,
    }));

  const rows = notices
    .map((n) => ({
      id: n.id,
      title: n.title,
      institution: n.notice_institution ?? n.demand_institution,
      closesAt: n.closes_at,
      budget: n.budget_amount ?? n.estimated_price,
      detailUrl: n.detail_url,
      matches: matchNotice(
        {
          title: n.title,
          institution: n.notice_institution ?? n.demand_institution,
          budget: n.budget_amount ?? n.estimated_price,
          closesAt: n.closes_at,
          body: bodies.get(n.id) ?? null,
        },
        companies,
      )
        .slice(0, 8)
        // Already handed off is shown, not hidden — hiding it removes the only
        // way to answer "did I send that?".
        .map((m) => ({
          ...m,
          sentAt: sent.get(sentKey(m.id, n.id))?.sentAt ?? null,
          sector: companies.find((c) => c.id === m.id)?.sectors.join(" · ") ?? "",
        })),
    }))
    // A tender that suits nobody has nothing to do on this screen.
    .filter((r) => r.matches.length > 0);

  return <PortfolioView rows={rows} companyCount={companies.length} operator={brand.operator} />;
}
