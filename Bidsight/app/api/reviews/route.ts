import { NextResponse } from "next/server";
import { acknowledgeReview, upsertReview } from "@/lib/store";
import { requireScope } from "@/lib/workspace";

export const runtime = "nodejs";

const STATUSES = new Set(["pending", "go", "skip"]);

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as {
      noticeId?: string;
      status?: string;
      proposalResult?: string | null;
      orgType?: string | null;
      reviewDue?: string | null;
      memo?: string | null;
      overrideReason?: string | null;
      /** Clear the screener's "needs review" flag. */
      acknowledge?: boolean;
    };
    if (!body.noticeId) {
      return NextResponse.json({ error: "noticeId is required" }, { status: 400 });
    }
    if (body.status !== undefined && !STATUSES.has(body.status)) {
      return NextResponse.json({ error: `unknown status: ${body.status}` }, { status: 400 });
    }

    // The decision belongs to a workspace, so it is written against whichever
    // one is being viewed — not to a workspace named in the request.
    const scope = await requireScope();
    if (!scope.ok) return NextResponse.json({ error: scope.error }, { status: scope.status });

    const review = await upsertReview(scope.tenant.id, {
      noticeId: body.noticeId,
      status: body.status,
      proposalResult: body.proposalResult,
      orgType: body.orgType,
      reviewDue: body.reviewDue,
      memo: body.memo,
      overrideReason: body.overrideReason,
      actor: scope.user.name,
    });

    let acknowledged = false;
    if (body.acknowledge) {
      acknowledged = await acknowledgeReview(scope.tenant.id, body.noticeId, scope.user.name);
    }

    return NextResponse.json({ ok: true, review, acknowledged });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
