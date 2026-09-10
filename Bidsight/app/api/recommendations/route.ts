import { NextResponse } from "next/server";
import { markSent, unmarkSent } from "@/lib/store";
import { requireOperator } from "@/lib/workspace";

export const runtime = "nodejs";

/**
 * Hand-off record — which tenders went to which company.
 *
 * Copying a message is not the same as sending it, and without a record you
 * cannot tell the next day what was passed on. Sending the same tender twice,
 * or not sending it because you thought you had, are both routine without this.
 *
 * The record covers **the fact of sending only.** Whether the company opened it
 * or bid on it belongs to a different tool.
 *
 * In the demo nothing is transmitted: the hand-off is recorded locally and the
 * message is copied to the clipboard for a person to send themselves.
 */
export async function POST(req: Request) {
  const scope = await requireOperator();
  if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

  try {
    const body = (await req.json()) as {
      tenantId?: string;
      noticeIds?: string[];
      undo?: boolean;
    };
    if (!body.tenantId || !Array.isArray(body.noticeIds) || body.noticeIds.length === 0) {
      return NextResponse.json({ error: "tenantId and noticeIds are required" }, { status: 400 });
    }

    const n = body.undo
      ? await unmarkSent(body.tenantId, body.noticeIds)
      : await markSent(body.tenantId, body.noticeIds, scope.user.name);

    return NextResponse.json({ ok: true, count: n, simulated: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
