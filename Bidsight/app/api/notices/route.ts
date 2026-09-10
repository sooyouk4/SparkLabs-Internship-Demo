import { NextResponse } from "next/server";
import { listDashboard, loadActiveKeywords } from "@/lib/store";
import { currentScope } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

  // Which workspace's list this is comes from the view cookie, never from the
  // query string. Taking it from the URL would let one workspace's list be
  // opened by editing the address.
  const { tenant } = await currentScope();

  // The matched-keyword chips are recomputed on read, so the active list has to
  // be this workspace's before the rows are built.
  await loadActiveKeywords(tenant.id);

  try {
    const rows = await listDashboard(tenant.id, opts);
    return NextResponse.json({ rows });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
