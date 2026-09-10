import { buildWorkbook } from "@/lib/export";
import { listDashboard } from "@/lib/store";
import { currentScope } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Download the list exactly as it is filtered on screen. The query string is
 * the same one the list itself uses, so what you see is what you get.
 */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const opts = {
    onlyRelevant: p.get("onlyRelevant") === "1",
    includeExpired: p.get("includeExpired") === "1",
    minTotal: p.get("minTotal") ? Number(p.get("minTotal")) : undefined,
    search: p.get("q") ?? undefined,
    status: p.get("status") ?? undefined,
    needsReview: p.get("needsReview") === "1",
  };

  const { tenant } = await currentScope();
  const rows = await listDashboard(tenant.id, opts);
  const buf = await buildWorkbook(rows);
  const today = new Date().toISOString().slice(0, 10);
  const filename = `bidsight-${tenant.id}-${today}.xlsx`;

  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
