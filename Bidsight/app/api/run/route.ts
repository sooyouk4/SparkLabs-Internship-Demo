import { NextResponse } from "next/server";
import { backlogSize, lastRuns, rescreenAll, runIntake } from "@/lib/store";
import { requireScope } from "@/lib/workspace";

export const runtime = "nodejs";

/**
 * Intake and screening.
 *
 * In the original this called the national procurement portal, downloaded every
 * attachment it found, and screened whatever was new — on a schedule and on
 * demand. The demo keeps the shape and drops the network: the feed is a local
 * backlog of fixtures, and screening is the local rule engine.
 *
 * The batching is preserved deliberately. The original could not finish a full
 * intake inside one request, so it did a few at a time and said how many were
 * left. That is a real part of how the screen behaves, and losing it would make
 * the demo feel simpler than the product was.
 *
 * `{ mine: true }` re-screens what is already collected without touching the
 * feed — the path a workspace uses after changing its own rubric.
 */
export async function POST(req: Request) {
  const scope = await requireScope();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  const body = (await req.json().catch(() => ({}))) as { mine?: boolean; limit?: number };

  try {
    if (body.mine) {
      const evaluated = await rescreenAll(scope.tenant.id);
      return NextResponse.json({
        fetched: 0,
        attached: 0,
        evaluated,
        failed: 0,
        hasMore: false,
        simulated: true,
      });
    }

    const result = await runIntake(scope.tenant.id, body.limit ?? 3);
    return NextResponse.json({ ...result, simulated: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

/** Run history and how much of the simulated feed is left. */
export async function GET() {
  return NextResponse.json({ runs: await lastRuns(), remaining: await backlogSize() });
}
